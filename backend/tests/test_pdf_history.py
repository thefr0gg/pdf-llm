import hashlib
import io
import json
import struct
import unittest
from datetime import UTC, datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

import httpx
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.auth.dependency import get_auth
from backend.database.deps import get_db
from backend.database.tables import Base, PdfExtraction, UploadedPdf, User
from backend.llm.client import ChatCompletionResult
from backend.llm.extraction_schema import LLM_EXTRACTION_RESPONSE_FORMAT
from backend.pdf import pipeline
from backend.pdf_ocr import _recognized_ocr_data, layout_text
from backend.routes.pdf import pdf_router, review
from backend.settings import settings
from backend.storage.pdf_storage import PdfStorageManager


class FakeAuth:
    def get_current_user(self, request):
        return SimpleNamespace(
            matricule=request.headers.get("x-user", "tester"),
            scopes=request.headers.get("x-scopes", ""),
        )


class PdfHistoryTests(unittest.TestCase):
    def setUp(self):
        self.storage_dir = TemporaryDirectory()
        self.original_storage_dir = settings.pdf_storage_dir
        settings.pdf_storage_dir = self.storage_dir.name
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.session_factory = sessionmaker(bind=self.engine, expire_on_commit=False)
        with self.session_factory() as db:
            db.add_all(
                [
                    User(
                        matricule="tester",
                        first_name="Test",
                        family_name="User",
                        password_hash="test",
                    ),
                    User(
                        matricule="other",
                        first_name="Other",
                        family_name="User",
                        password_hash="test",
                    ),
                    User(
                        matricule="administrator",
                        first_name="Admin",
                        family_name="Account",
                        password_hash="test",
                        scopes="admin",
                    ),
                ]
            )
            db.commit()

        app = FastAPI()
        app.include_router(pdf_router)
        app.dependency_overrides[get_auth] = lambda: FakeAuth()
        app.dependency_overrides[get_db] = self._get_db
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()
        self.engine.dispose()
        settings.pdf_storage_dir = self.original_storage_dir
        self.storage_dir.cleanup()

    def _get_db(self):
        with self.session_factory() as db:
            yield db

    def _upload(self, content: bytes, filename: str = "scan.pdf", user: str = "tester"):
        return self.client.post(
            "/api/v1/pdfs",
            headers={"x-user": user},
            files={"file": (filename, content, "application/pdf")},
        )

    def test_page_count_is_read_from_the_file(self):
        from pypdf import PdfWriter

        writer = PdfWriter()
        writer.add_blank_page(width=200, height=200)
        writer.add_blank_page(width=200, height=200)
        content = io.BytesIO()
        writer.write(content)
        pdf_id = self._upload(content.getvalue()).json()["id"]

        response = self.client.get(f"/api/v1/pdfs/{pdf_id}/pages")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"page_count": 2})

    def test_identical_uploads_reuse_record_per_user(self):
        content = b"%PDF-1.7\nscanned sample"

        first = self._upload(content)
        duplicate = self._upload(content, filename="renamed.pdf")
        other_user = self._upload(content, user="other")

        self.assertEqual(first.status_code, 201)
        self.assertEqual(
            first.json()["content_sha256"], hashlib.sha256(content).hexdigest()
        )
        self.assertFalse(first.json()["duplicate"])
        self.assertEqual(duplicate.status_code, 200)
        self.assertTrue(duplicate.json()["duplicate"])
        self.assertEqual(duplicate.json()["id"], first.json()["id"])
        self.assertEqual(other_user.status_code, 201)
        self.assertNotEqual(other_user.json()["id"], first.json()["id"])

    def test_legacy_pdf_is_hashed_and_reused(self):
        content = b"%PDF-1.7\nlegacy scan"
        storage = PdfStorageManager(settings.pdf_storage_dir)
        stored_name, _ = storage.save("legacy.pdf", content)
        with self.session_factory() as db:
            legacy = UploadedPdf(
                user_id="tester",
                original_name="legacy.pdf",
                stored_name=stored_name,
                content_type="application/pdf",
                size_bytes=len(content),
            )
            db.add(legacy)
            db.commit()
            legacy_id = legacy.id

        duplicate = self._upload(content, filename="re-upload.pdf")

        self.assertEqual(duplicate.status_code, 200)
        self.assertEqual(duplicate.json()["id"], legacy_id)
        self.assertEqual(
            duplicate.json()["content_sha256"],
            hashlib.sha256(content).hexdigest(),
        )
        with self.session_factory() as db:
            self.assertEqual(
                db.get(UploadedPdf, legacy_id).content_sha256,
                hashlib.sha256(content).hexdigest(),
            )

    def test_pdf_overview_is_paginated_scoped_and_includes_latest_ocr_metrics(self):
        tester_pdf = self._upload(b"%PDF-1.7\ntester scan").json()
        self._upload(b"%PDF-1.7\nother scan", user="other")
        with self.session_factory() as db:
            db.add(
                PdfExtraction(
                    pdf_id=tester_pdf["id"],
                    page_count=1,
                    extracted_text="recognized",
                    analysis="result",
                    ocr_data=[
                        {
                            "page": 1,
                            "text": "recognized",
                            "predictions": [
                                {"res": {"rec_scores": [0.8, 0.9, 1.0, 1.2]}}
                            ],
                        }
                    ],
                    ocr_duration_ms=1234,
                )
            )
            db.commit()

        admin_headers = {"x-user": "tester", "x-scopes": "admin"}
        first_page = self.client.get(
            "/api/v1/pdfs/overview?limit=1&offset=0",
            headers=admin_headers,
        )
        second_page = self.client.get(
            "/api/v1/pdfs/overview?limit=1&offset=1",
            headers=admin_headers,
        )
        self.assertEqual(first_page.status_code, 200, first_page.text)
        self.assertEqual(second_page.status_code, 200, second_page.text)
        self.assertEqual(first_page.json()["total"], 2)
        self.assertEqual(len(first_page.json()["items"]), 1)
        self.assertEqual(len(second_page.json()["items"]), 1)
        self.assertNotEqual(
            first_page.json()["items"][0]["id"],
            second_page.json()["items"][0]["id"],
        )
        self.assertEqual(
            {
                item["display_name"]: item["upload_count"]
                for item in first_page.json()["uploads_by_user"]
            },
            {"Test User": 1, "Other User": 1},
        )
        tester_entry = next(
            item
            for item in self.client.get(
                "/api/v1/pdfs/overview?limit=10",
                headers=admin_headers,
            ).json()["items"]
            if item["id"] == tester_pdf["id"]
        )
        self.assertEqual(tester_entry["uploader_name"], "Test User")
        self.assertEqual(tester_entry["ocr_duration_ms"], 1234)
        self.assertAlmostEqual(tester_entry["average_ocr_confidence"], 0.9)

        user_view = self.client.get(
            "/api/v1/pdfs/overview",
            headers={"x-user": "tester"},
        )
        self.assertEqual(user_view.status_code, 200, user_view.text)
        self.assertEqual(user_view.json()["total"], 1)
        self.assertEqual(user_view.json()["items"][0]["id"], tester_pdf["id"])
        self.assertEqual(len(user_view.json()["uploads_by_user"]), 1)

    def test_pdf_overview_marks_admin_uploaders(self):
        uploaded = self._upload(
            b"%PDF-1.7\nadmin scan",
            user="administrator",
        ).json()

        response = self.client.get(
            "/api/v1/pdfs/overview",
            headers={"x-user": "tester", "x-scopes": "admin"},
        )

        self.assertEqual(response.status_code, 200, response.text)
        admin_pdf = next(
            item for item in response.json()["items"] if item["id"] == uploaded["id"]
        )
        self.assertTrue(admin_pdf["uploader_is_admin"])
        admin_count = next(
            item
            for item in response.json()["uploads_by_user"]
            if item["user_id"] == "administrator"
        )
        self.assertTrue(admin_count["is_admin"])

    def test_pdf_overview_filters_by_filename_and_uploader(self):
        self._upload(
            b"%PDF-1.7\nalpha",
            filename="alpha-contract.pdf",
            user="tester",
        ).json()
        self._upload(
            b"%PDF-1.7\nbeta",
            filename="beta-report.pdf",
            user="other",
        )
        self._upload(
            b"%PDF-1.7\nolder report",
            filename="older-report.pdf",
            user="other",
        )

        response = self.client.get(
            "/api/v1/pdfs/overview?search=REPORT&user_id=other",
            headers={"x-user": "administrator", "x-scopes": "admin"},
        )

        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertEqual(payload["total"], 3)
        self.assertEqual(payload["filtered_total"], 2)
        self.assertEqual(
            {item["original_name"] for item in payload["items"]},
            {"beta-report.pdf", "older-report.pdf"},
        )
        self.assertEqual(len(payload["uploads_by_user"]), 2)

    def test_admin_can_delete_other_users_pdf(self):
        single_pdf = self._upload(
            b"%PDF-1.7\nsingle delete",
            filename="single-delete.pdf",
            user="other",
        ).json()
        with self.session_factory() as db:
            single_stored_name = db.get(UploadedPdf, single_pdf["id"]).stored_name
            db.add(
                PdfExtraction(
                    pdf_id=single_pdf["id"],
                    page_count=1,
                    extracted_text="recognized",
                    analysis="result",
                )
            )
            db.commit()

        denied_single = self.client.delete(
            f"/api/v1/pdfs/{single_pdf['id']}",
            headers={"x-user": "tester"},
        )
        self.assertEqual(denied_single.status_code, 404)

        admin_headers = {"x-user": "administrator", "x-scopes": "admin"}
        single_delete = self.client.delete(
            f"/api/v1/pdfs/{single_pdf['id']}",
            headers=admin_headers,
        )

        self.assertEqual(single_delete.status_code, 204)
        self.assertFalse((Path(settings.pdf_storage_dir) / single_stored_name).exists())
        with self.session_factory() as db:
            self.assertIsNone(db.get(UploadedPdf, single_pdf["id"]))
            self.assertEqual(
                db.query(PdfExtraction)
                .filter(PdfExtraction.pdf_id == single_pdf["id"])
                .count(),
                0,
            )

    def test_only_reviewers_can_verify_other_users_extractions(self):
        pdf_id = self._upload(b"%PDF-1.7\nreview sample").json()["id"]
        with self.session_factory() as db:
            extraction = PdfExtraction(
                pdf_id=pdf_id,
                page_count=1,
                extracted_text="recognized",
                analysis="{}",
            )
            db.add(extraction)
            db.commit()
            extraction_id = extraction.id
        url = f"/api/v1/pdfs/{pdf_id}/extractions/{extraction_id}/review"
        corrected = {
            "document_type": "receipt",
            "title": None,
            "summary": None,
            "parties": [],
            "dates": [],
            "amounts": [],
            "identifiers": [],
            "key_values": [],
        }
        regular = {"x-user": "other"}
        reviewer = {"x-user": "other", "x-scopes": "reviewer"}

        self.assertEqual(
            self.client.put(url, json=corrected, headers=regular).status_code, 403
        )
        self.assertEqual(
            self.client.get("/api/v1/pdfs/review-queue", headers=regular).status_code,
            403,
        )
        self.assertEqual(
            self.client.get(f"/api/v1/pdfs/{pdf_id}", headers=regular).status_code, 404
        )
        self.assertEqual(
            self.client.get(f"/api/v1/pdfs/{pdf_id}", headers=reviewer).status_code, 200
        )
        pending = self.client.get("/api/v1/pdfs/review-queue", headers=reviewer).json()
        self.assertEqual([item["extraction_id"] for item in pending], [extraction_id])

        result = self.client.put(url, json=corrected, headers=reviewer)

        self.assertEqual(result.status_code, 200, result.text)
        self.assertEqual(result.json()["reviewed_by"], "other")
        # The reviewer is named, not just identified.
        self.assertEqual(result.json()["reviewer_name"], "Other User")
        self.assertEqual(result.json()["analysis"], "{}")
        self.assertEqual(json.loads(result.json()["corrected_analysis"]), corrected)
        self.assertEqual(
            self.client.get("/api/v1/pdfs/review-queue", headers=reviewer).json(), []
        )

    def test_a_review_updates_rag_only_for_the_latest_extraction(self):
        pdf_id = self._upload(b"%PDF-1.7\nrag sample").json()["id"]
        with self.session_factory() as db:
            ids = []
            for day in (1, 2):
                extraction = PdfExtraction(
                    pdf_id=pdf_id,
                    page_count=1,
                    extracted_text="recognized",
                    analysis="{}",
                    created_at=datetime(2026, 1, day, tzinfo=UTC),
                )
                db.add(extraction)
                db.commit()
                ids.append(extraction.id)
        corrected = {
            "document_type": "receipt",
            "title": None,
            "summary": None,
            "parties": [],
            "dates": [],
            "amounts": [],
            "identifiers": [],
            "key_values": [],
        }
        reviewer = {"x-user": "other", "x-scopes": "reviewer"}
        self.client.app.state.db_sessionmaker = self.session_factory
        url = f"/api/v1/pdfs/{pdf_id}/extractions/{{}}/review"

        with patch.object(review, "index_record") as index:
            self.client.put(url.format(ids[0]), json=corrected, headers=reviewer)
            index.assert_not_called()
            self.client.put(url.format(ids[1]), json=corrected, headers=reviewer)

        index.assert_called_once()
        self.assertEqual(index.call_args.kwargs["user_id"], "tester")
        self.assertTrue(index.call_args.kwargs["verified"])
        self.assertEqual(index.call_args.kwargs["analysis"].document_type, "receipt")

        with patch.object(review, "index_record", side_effect=RuntimeError("down")):
            saved = self.client.put(
                url.format(ids[1]), json=corrected, headers=reviewer
            )
        self.assertEqual(saved.status_code, 200, saved.text)

    def test_a_reviewer_can_clean_the_ocr_text_and_keep_the_original(self):
        pdf_id = self._upload(b"%PDF-1.7\ngibberish").json()["id"]
        with self.session_factory() as db:
            extraction = PdfExtraction(
                pdf_id=pdf_id,
                page_count=1,
                extracted_text="Total 7,60 ~#@",
                analysis="{}",
                ocr_data=[{"page": 1, "text": "Total 7,60 ~#@", "predictions": []}],
            )
            db.add(extraction)
            db.commit()
            url = f"/api/v1/pdfs/{pdf_id}/extractions/{extraction.id}/review"
        fields = {
            "document_type": "receipt",
            "title": None,
            "summary": None,
            "parties": [],
            "dates": [],
            "amounts": [],
            "identifiers": [],
            "key_values": [],
        }
        reviewer = {"x-user": "other", "x-scopes": "reviewer"}

        def put(**extra):
            return self.client.put(url, json={**fields, **extra}, headers=reviewer)

        saved = put(corrected_pages=["Total 7,60"]).json()

        self.assertEqual(saved["corrected_pages"], ["Total 7,60"])
        self.assertEqual(saved["extracted_text"], "Total 7,60 ~#@")
        self.assertEqual(saved["ocr_data"][0]["text"], "Total 7,60 ~#@")
        self.assertNotIn("corrected_pages", saved["corrected_analysis"])
        # Left alone when not sent, cleared when set back to what OCR read.
        self.assertEqual(put().json()["corrected_pages"], ["Total 7,60"])
        self.assertIsNone(
            put(corrected_pages=["Total 7,60 ~#@"]).json()["corrected_pages"]
        )
        self.assertEqual(put(corrected_pages=["a", "b"]).status_code, 422)

    def test_reviewers_cannot_upload(self):
        reviewer = {"x-user": "other", "x-scopes": "reviewer"}
        files = {"file": ("scan.pdf", b"%PDF-1.7\nnope", "application/pdf")}

        single = self.client.post("/api/v1/pdfs", headers=reviewer, files=files)
        batch = self.client.post(
            "/api/v1/pdfs/batch",
            headers=reviewer,
            files=[("files", files["file"])],
        )
        admin = self.client.post(
            "/api/v1/pdfs",
            headers={"x-user": "administrator", "x-scopes": "admin,reviewer"},
            files=files,
        )

        self.assertEqual(single.status_code, 403)
        self.assertEqual(batch.status_code, 403)
        self.assertEqual(admin.status_code, 201)

    def test_overviews_show_each_role_its_own_work(self):
        waiting = self._upload(b"%PDF-1.7\nwaiting").json()["id"]
        done = self._upload(b"%PDF-1.7\ndone").json()["id"]
        self._upload(b"%PDF-1.7\nnever extracted")
        with self.session_factory() as db:
            for pdf_id, reviewed_by in ((waiting, None), (done, "other")):
                db.add(
                    PdfExtraction(
                        pdf_id=pdf_id,
                        page_count=1,
                        extracted_text="recognized",
                        analysis="{}",
                        reviewed_by=reviewed_by,
                        reviewed_at=datetime.now(UTC) if reviewed_by else None,
                    )
                )
            db.commit()
        reviewer = {"x-user": "other", "x-scopes": "reviewer"}

        mine = self.client.get(
            "/api/v1/pdfs/overview", headers={"x-user": "tester"}
        ).json()
        self.assertEqual(
            mine["status_counts"], {"not_extracted": 1, "pending": 1, "verified": 1}
        )
        self.assertEqual(
            {item["id"]: item["status"] for item in mine["items"]}[done], "verified"
        )
        # A reviewer's general overview holds nothing of other people's.
        self.assertEqual(
            self.client.get("/api/v1/pdfs/overview", headers=reviewer).json()["total"],
            0,
        )

        work = self.client.get("/api/v1/pdfs/review-overview", headers=reviewer).json()
        self.assertEqual(work["pending_total"], 1)
        self.assertEqual([item["pdf_id"] for item in work["pending"]], [waiting])
        self.assertEqual([item["pdf_id"] for item in work["reviewed"]], [done])
        self.assertEqual(work["reviewed_total"], 1)
        self.assertEqual(work["reviewed_last_7_days"], 1)
        self.assertEqual(
            self.client.get(
                "/api/v1/pdfs/review-overview", headers={"x-user": "tester"}
            ).status_code,
            403,
        )

    def test_page_images_match_ocr_scale_and_follow_read_access(self):
        import pypdfium2 as pdfium

        document = pdfium.PdfDocument.new()
        document.new_page(72, 144)
        buffer = io.BytesIO()
        document.save(buffer)
        document.close()
        pdf_id = self._upload(buffer.getvalue()).json()["id"]
        url = f"/api/v1/pdfs/{pdf_id}/pages/1"

        image = self.client.get(url)

        self.assertEqual(image.status_code, 200, image.text)
        self.assertEqual(image.headers["content-type"], "image/png")
        # Width and height from the PNG header: 1x2 inches at 200 dpi.
        width, height = struct.unpack(">II", image.content[16:24])
        self.assertEqual((width, height), (200, 400))
        self.assertEqual(
            self.client.get(url, headers={"x-user": "other"}).status_code, 404
        )
        reviewer = {"x-user": "other", "x-scopes": "reviewer"}
        self.assertEqual(self.client.get(url, headers=reviewer).status_code, 200)
        for missing in (0, 2):
            response = self.client.get(f"/api/v1/pdfs/{pdf_id}/pages/{missing}")
            self.assertEqual(response.status_code, 404)

    def test_history_returns_the_text_ocr_was_unsure_about(self):
        pdf_id = self._upload(b"%PDF-1.7\nuncertain sample").json()["id"]
        with self.session_factory() as db:
            db.add(
                PdfExtraction(
                    pdf_id=pdf_id,
                    page_count=2,
                    extracted_text="recognized",
                    analysis="{}",
                    ocr_data=[
                        {
                            "page": 1,
                            "text": "58,9",
                            "predictions": [],
                            "low_confidence": ["58,9"],
                        },
                        {"page": 2, "text": "old result", "predictions": []},
                    ],
                )
            )
            db.commit()

        response = self.client.get(f"/api/v1/pdfs/{pdf_id}/extractions")

        pages = response.json()[0]["ocr_data"]
        self.assertEqual([page["low_confidence"] for page in pages], [["58,9"], None])

    def _pdf_of(self, *page_sizes):
        import pypdfium2 as pdfium

        document = pdfium.PdfDocument.new()
        for width, height in page_sizes:
            document.new_page(width, height)
        buffer = io.BytesIO()
        document.save(buffer)
        document.close()
        return self._upload(buffer.getvalue()).json()["id"]

    def test_oversized_documents_are_refused(self):
        many_pages = self._pdf_of((72, 72), (72, 72))
        huge_page = self._pdf_of((14400, 14400))

        with patch.object(settings, "pdf_max_pages", 1):
            response = self.client.post(f"/api/v1/pdfs/{many_pages}/extract")
        self.assertEqual(response.status_code, 422, response.text)
        self.assertIn("limit is 1", response.json()["detail"])

        response = self.client.get(f"/api/v1/pdfs/{huge_page}/pages/1")
        self.assertEqual(response.status_code, 422, response.text)

        sliver = self._pdf_of((0.01, 100000))
        response = self.client.get(f"/api/v1/pdfs/{sliver}/pages/1")
        self.assertEqual(response.status_code, 422, response.text)

        long_text = {0: {"text": "word " * 100, "predictions": []}}
        with (
            patch.object(pipeline, "recognize_pdf_pages", return_value=long_text),
            patch.object(pipeline, "chat_completion") as llm_mock,
            patch.object(settings, "rag_document_char_budget", 100),
            patch.object(settings, "llm_max_document_parts", 2),
        ):
            response = self.client.post(f"/api/v1/pdfs/{huge_page}/extract")
        self.assertEqual(response.status_code, 422, response.text)
        llm_mock.assert_not_called()

    def test_ocr_conversion_preserves_json_predictions(self):
        prediction = SimpleNamespace(
            json={
                "input_path": "C:/temporary/page.png",
                "res": {
                    "rec_texts": [" recognized text "],
                    "rec_scores": [0.98],
                    "rec_boxes": [[1, 2, 30, 40]],
                },
            }
        )

        predictions = _recognized_ocr_data([prediction])
        text, _, _ = layout_text(predictions)

        self.assertEqual(text, "recognized text")
        self.assertEqual(predictions[0]["res"]["rec_scores"], [0.98])
        self.assertEqual(predictions[0]["res"]["rec_boxes"], [[1, 2, 30, 40]])
        self.assertNotIn("input_path", predictions[0])
        json.dumps(predictions)

    def test_each_scanned_pdf_extraction_is_saved_in_history(self):
        content = b"%PDF-1.7\nscanned sample"
        uploaded = self._upload(content)
        pdf_id = uploaded.json()["id"]
        structured_analysis = {
            "document_type": "invoice",
            "title": "Sample invoice",
            "summary": "Invoice from Example Co.",
            "parties": [{"name": "Example Co.", "role": "issuer"}],
            "dates": [{"label": "Issue date", "value": "2025-01-03"}],
            "amounts": [{"label": "Total", "value": "$19.95", "currency": "USD"}],
            "identifiers": [{"type": "Invoice number", "value": "INV-001"}],
            "key_values": [{"label": "Payment terms", "value": "Net 30"}],
        }

        with (
            patch.object(
                pipeline,
                "PdfReader",
                return_value=SimpleNamespace(pages=[object(), object()]),
            ),
            patch.object(
                pipeline,
                "recognize_pdf_pages",
                return_value={
                    0: {
                        "text": "scanned page one",
                        "predictions": [
                            {
                                "res": {
                                    "rec_texts": ["scanned page one"],
                                    "rec_scores": [0.98],
                                    "rec_boxes": [[1, 2, 30, 40]],
                                }
                            }
                        ],
                    },
                    1: {
                        "text": "scanned page two",
                        "predictions": [
                            {
                                "res": {
                                    "rec_texts": ["scanned page two"],
                                    "rec_scores": [0.97],
                                    "rec_boxes": [[2, 3, 40, 50]],
                                }
                            }
                        ],
                    },
                },
            ) as ocr_mock,
            patch.object(
                pipeline,
                "get_llm_config",
                return_value={
                    "ocr_language": "en",
                    "max_pdf_files_per_upload": 10,
                    "extraction_prompt": "{text}",
                    "model_name": "/models/qwen3.5-4b-q4_k_m.gguf",
                },
            ),
            patch.object(
                pipeline,
                "chat_completion",
                return_value=ChatCompletionResult(
                    content=json.dumps(structured_analysis),
                    prompt_tokens=42,
                    completion_tokens=7,
                ),
            ) as llm_mock,
        ):
            for custom_prompt in (None, "Only extract the invoice total."):
                extract_url = f"/api/v1/pdfs/{pdf_id}/extract"
                if custom_prompt:
                    result = self.client.post(
                        extract_url,
                        json={"custom_prompt": custom_prompt},
                    )
                else:
                    result = self.client.post(extract_url)
                self.assertEqual(result.status_code, 200, result.text)
                self.assertEqual(
                    result.json()["extracted_text"],
                    "scanned page one\n\nscanned page two",
                )
                self.assertEqual(
                    json.loads(result.json()["analysis"]),
                    structured_analysis,
                )
                self.assertEqual(result.json()["ocr_data"][0]["page"], 1)
                self.assertEqual(result.json()["pdf_size_bytes"], len(content))
                self.assertGreaterEqual(result.json()["total_duration_ms"], 0)
                self.assertGreaterEqual(result.json()["ocr_duration_ms"], 0)
                self.assertGreaterEqual(result.json()["ocr_process_cpu_time_ms"], 0)
                self.assertGreater(result.json()["ocr_process_peak_rss_bytes"], 0)
                self.assertGreaterEqual(
                    result.json()["ocr_process_peak_rss_delta_bytes"],
                    0,
                )
                self.assertGreaterEqual(result.json()["llm_duration_ms"], 0)
                self.assertEqual(
                    result.json()["extracted_text_chars"],
                    len("scanned page one\n\nscanned page two"),
                )
                self.assertEqual(
                    result.json()["analysis_chars"],
                    len(result.json()["analysis"]),
                )
                self.assertEqual(result.json()["llm_prompt_tokens"], 42)
                self.assertEqual(result.json()["llm_completion_tokens"], 7)
                self.assertEqual(
                    result.json()["llm_model"],
                    "/models/qwen3.5-4b-q4_k_m.gguf",
                )
                self.assertEqual(result.json()["ocr_language"], "en")
                self.assertEqual(
                    result.json()["ocr_data"][0]["predictions"][0]["res"]["rec_scores"],
                    [0.98],
                )

            self.assertEqual(ocr_mock.call_args_list[0].args[1], [0, 1])
            self.assertEqual(
                llm_mock.call_args_list[0].kwargs["messages"][1]["content"],
                "scanned page one\n\nscanned page two",
            )
            custom_extraction_prompt = llm_mock.call_args_list[1].kwargs["messages"][1][
                "content"
            ]
            self.assertIn(
                "Additional extraction instructions for this PDF:\nOnly extract the invoice total.",
                custom_extraction_prompt,
            )
            self.assertIn(
                "scanned page one\n\nscanned page two", custom_extraction_prompt
            )
            self.assertEqual(
                llm_mock.call_args.kwargs["chat_template_kwargs"],
                {"enable_thinking": False},
            )
            self.assertEqual(
                llm_mock.call_args.kwargs["response_format"],
                LLM_EXTRACTION_RESPONSE_FORMAT,
            )

        history = self.client.get(f"/api/v1/pdfs/{pdf_id}/extractions")
        self.assertEqual(history.status_code, 200)
        self.assertEqual(len(history.json()), 2)
        self.assertTrue(
            all(
                json.loads(item["analysis"]) == structured_analysis
                for item in history.json()
            )
        )
        self.assertEqual(history.json()[0]["ocr_data"][1]["page"], 2)
        self.assertEqual(history.json()[0]["pdf_size_bytes"], len(content))
        self.assertIsNotNone(history.json()[0]["ocr_process_cpu_time_ms"])
        self.assertIsNotNone(history.json()[0]["ocr_process_peak_rss_bytes"])
        self.assertEqual(history.json()[0]["llm_prompt_tokens"], 42)

        admin_history = self.client.get(
            f"/api/v1/pdfs/{pdf_id}/extractions",
            headers={"x-user": "administrator", "x-scopes": "admin"},
        )
        self.assertEqual(admin_history.status_code, 200, admin_history.text)
        self.assertEqual(len(admin_history.json()), 2)

        unauthorized = self.client.get(
            f"/api/v1/pdfs/{pdf_id}/extractions",
            headers={"x-user": "other"},
        )
        self.assertEqual(unauthorized.status_code, 404)

    def test_llm_timeout_returns_gateway_timeout(self):
        uploaded = self._upload(b"%PDF-1.7\nscanned sample")
        pdf_id = uploaded.json()["id"]
        timeout = httpx.ReadTimeout(
            "timed out",
            request=httpx.Request("POST", "http://llama/v1/chat/completions"),
        )

        with (
            patch.object(
                pipeline,
                "PdfReader",
                return_value=SimpleNamespace(pages=[object()]),
            ),
            patch.object(
                pipeline,
                "recognize_pdf_pages",
                return_value={0: {"text": "recognized text", "predictions": []}},
            ),
            patch.object(
                pipeline,
                "get_llm_config",
                return_value={
                    "ocr_language": "en",
                    "max_pdf_files_per_upload": 10,
                    "extraction_prompt": "{text}",
                    "model_name": "/models/qwen3.5-4b-q4_k_m.gguf",
                },
            ),
            patch.object(
                pipeline,
                "chat_completion",
                side_effect=timeout,
            ),
        ):
            result = self.client.post(f"/api/v1/pdfs/{pdf_id}/extract")

        self.assertEqual(result.status_code, 504)
        self.assertIn("configured timeout", result.json()["detail"])
        history = self.client.get(f"/api/v1/pdfs/{pdf_id}/extractions")
        self.assertEqual(history.status_code, 200)
        self.assertEqual(history.json(), [])

    def test_empty_or_truncated_llm_answer_is_not_saved(self):
        invalid_responses = [
            ("", "length"),
            ('{"partial":', "length"),
            ('{"title":"Old format"}', "stop"),
        ]
        for content, finish_reason in invalid_responses:
            uploaded = self._upload(b"%PDF-1.7\nscanned sample")
            pdf_id = uploaded.json()["id"]

            with (
                patch.object(
                    pipeline,
                    "PdfReader",
                    return_value=SimpleNamespace(pages=[object()]),
                ),
                patch.object(
                    pipeline,
                    "recognize_pdf_pages",
                    return_value={0: {"text": "recognized text", "predictions": []}},
                ),
                patch.object(
                    pipeline,
                    "get_llm_config",
                    return_value={
                        "ocr_language": "en",
                        "max_pdf_files_per_upload": 10,
                        "extraction_prompt": "{text}",
                        "model_name": "test-model",
                    },
                ),
                patch.object(
                    pipeline,
                    "chat_completion",
                    return_value=ChatCompletionResult(
                        content=content,
                        prompt_tokens=42,
                        completion_tokens=6144,
                        finish_reason=finish_reason,
                        continuation_count=2,
                    ),
                ),
            ):
                result = self.client.post(f"/api/v1/pdfs/{pdf_id}/extract")

            self.assertEqual(result.status_code, 502)
            history = self.client.get(f"/api/v1/pdfs/{pdf_id}/extractions")
            self.assertEqual(history.status_code, 200)
            self.assertEqual(history.json(), [])


if __name__ == "__main__":
    unittest.main()
