import hashlib
import unittest
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.auth.dependency import get_auth
from backend.database.deps import get_db
from backend.database.tables import Base, UploadedPdf, User
from backend.routes import pdf_route
from backend.settings import settings
from backend.storage.pdf_storage import PdfStorageManager


class FakeAuth:
    def get_current_user(self, request):
        return SimpleNamespace(matricule=request.headers.get("x-user", "tester"))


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
                    User(matricule="tester", password_hash="test"),
                    User(matricule="other", password_hash="test"),
                ]
            )
            db.commit()

        app = FastAPI()
        app.include_router(pdf_route.pdf_router)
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

    def test_identical_uploads_reuse_record_per_user(self):
        content = b"%PDF-1.7\nscanned sample"

        first = self._upload(content)
        duplicate = self._upload(content, filename="renamed.pdf")
        other_user = self._upload(content, user="other")

        self.assertEqual(first.status_code, 201)
        self.assertEqual(first.json()["content_sha256"], hashlib.sha256(content).hexdigest())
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

    def test_each_scanned_pdf_extraction_is_saved_in_history(self):
        content = b"%PDF-1.7\nscanned sample"
        uploaded = self._upload(content)
        pdf_id = uploaded.json()["id"]

        with (
            patch.object(
                pdf_route,
                "PdfReader",
                return_value=SimpleNamespace(pages=[object(), object()]),
            ),
            patch.object(
                pdf_route,
                "recognize_pdf_pages",
                return_value={0: "scanned page one", 1: "scanned page two"},
            ) as ocr_mock,
            patch.object(
                pdf_route,
                "get_llm_config",
                return_value={
                    "ocr_language": "en",
                    "extraction_prompt": "{text}",
                    "model_name": "test-model",
                },
            ),
            patch.object(pdf_route, "chat_completion", return_value="structured result"),
        ):
            for _ in range(2):
                result = self.client.post(f"/api/v1/pdfs/{pdf_id}/extract")
                self.assertEqual(result.status_code, 200, result.text)
                self.assertEqual(
                    result.json()["extracted_text"],
                    "scanned page one\n\nscanned page two",
                )
                self.assertEqual(result.json()["analysis"], "structured result")

            self.assertEqual(ocr_mock.call_args_list[0].args[1], [0, 1])

        history = self.client.get(f"/api/v1/pdfs/{pdf_id}/extractions")
        self.assertEqual(history.status_code, 200)
        self.assertEqual(len(history.json()), 2)
        self.assertTrue(all(item["analysis"] == "structured result" for item in history.json()))

        unauthorized = self.client.get(
            f"/api/v1/pdfs/{pdf_id}/extractions",
            headers={"x-user": "other"},
        )
        self.assertEqual(unauthorized.status_code, 404)


if __name__ == "__main__":
    unittest.main()
