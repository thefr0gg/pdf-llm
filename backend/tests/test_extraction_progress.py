import asyncio
import threading
import unittest
from tempfile import TemporaryDirectory
from types import SimpleNamespace

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from starlette.websockets import WebSocketDisconnect

from backend.auth.auth import Auth
from backend.auth.dependency import get_auth
from backend.database.tables import Base, User
from backend.extraction_progress import ExtractionProgressBroker
from backend.pdf import pipeline
from backend.routes.pdf import pdf_router
from backend.settings import settings


class ExtractionProgressBrokerTests(unittest.IsolatedAsyncioTestCase):
    async def test_initial_snapshot_is_idle_and_updates_reach_all_subscribers(self):
        broker = ExtractionProgressBroker()
        queue_a, snapshot_a = broker.subscribe("pdf-a")
        queue_b, snapshot_b = broker.subscribe("pdf-a")
        other_queue, _ = broker.subscribe("pdf-b")

        self.assertEqual(snapshot_a.status, "idle")
        self.assertEqual(snapshot_b.status, "idle")

        broker.set_progress(
            "pdf-a",
            "running",
            "ocr",
            current_page=2,
            total_pages=4,
        )

        event_a = await asyncio.wait_for(queue_a.get(), timeout=1)
        event_b = await asyncio.wait_for(queue_b.get(), timeout=1)
        self.assertEqual(event_a.status, "running")
        self.assertEqual(event_a.stage, "ocr")
        self.assertEqual(event_a.current_page, 2)
        self.assertEqual(event_b, event_a)
        self.assertTrue(other_queue.empty())

    async def test_progress_can_be_published_from_worker_thread(self):
        broker = ExtractionProgressBroker()
        queue, _ = broker.subscribe("pdf-thread")

        worker = threading.Thread(
            target=broker.set_progress,
            args=("pdf-thread", "running", "llm"),
        )
        worker.start()
        worker.join(timeout=1)

        event = await asyncio.wait_for(queue.get(), timeout=1)
        self.assertEqual(event.stage, "llm")

    async def test_terminal_event_clears_active_state_and_unsubscribe_stops_events(
        self,
    ):
        broker = ExtractionProgressBroker()
        queue, _ = broker.subscribe("pdf-done")
        broker.set_progress("pdf-done", "running", "saving")

        broker.set_progress("pdf-done", "completed", "saving")
        events = [await asyncio.wait_for(queue.get(), timeout=1) for _ in range(2)]
        self.assertEqual([event.status for event in events], ["running", "completed"])

        _, snapshot = broker.subscribe("pdf-done")
        self.assertEqual(snapshot.status, "idle")

        broker.unsubscribe("pdf-done", queue)
        broker.set_progress("pdf-done", "failed", "llm")
        self.assertTrue(queue.empty())


class PdfExtractionProgressWebSocketTests(unittest.TestCase):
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
                        matricule="owner",
                        first_name="PDF",
                        family_name="Owner",
                        password_hash="test",
                    ),
                    User(
                        matricule="other",
                        first_name="Other",
                        family_name="User",
                        password_hash="test",
                    ),
                    User(
                        matricule="inactive",
                        first_name="Inactive",
                        family_name="User",
                        password_hash="test",
                        is_active=False,
                    ),
                ]
            )
            db.commit()

        app = FastAPI()
        app.include_router(pdf_router)
        app.state.db_sessionmaker = self.session_factory
        app.dependency_overrides[get_auth] = lambda: SimpleNamespace(
            get_current_user=lambda request: SimpleNamespace(
                matricule=request.headers.get("x-user", "owner"),
                scopes="",
            )
        )
        self.client = TestClient(app)
        self.pdf_id = self._upload_pdf("owner")
        self.allowed_origin = next(
            origin.strip()
            for origin in settings.cors_origins.split(",")
            if origin.strip()
        )

    def tearDown(self):
        pipeline.extraction_progress_broker.clear(self.pdf_id)
        self.client.close()
        self.engine.dispose()
        settings.pdf_storage_dir = self.original_storage_dir
        self.storage_dir.cleanup()

    def _upload_pdf(self, user: str) -> str:
        response = self.client.post(
            "/api/v1/pdfs",
            headers={"x-user": user},
            files={"file": ("scan.pdf", b"%PDF-1.7\nsample", "application/pdf")},
        )
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()["id"]

    def _token(self, user_id: str) -> str:
        with self.session_factory() as db:
            return Auth(db=db).create_access_token(user_id, [])

    def _connect_headers(self, user_id: str | None = "owner") -> dict[str, str]:
        headers = {"origin": self.allowed_origin}
        if user_id is not None:
            headers["cookie"] = f"access_token={self._token(user_id)}"
        return headers

    def test_owner_receives_snapshot_live_updates_and_terminal_event(self):
        with self.client.websocket_connect(
            f"/api/v1/pdfs/{self.pdf_id}/extraction-progress/ws",
            headers=self._connect_headers(),
        ) as websocket:
            self.assertEqual(websocket.receive_json()["status"], "idle")

            pipeline.set_progress(
                self.pdf_id,
                "running",
                "ocr",
                current_page=1,
                total_pages=3,
            )
            running = websocket.receive_json()
            self.assertEqual(running["pdf_id"], self.pdf_id)
            self.assertEqual(running["status"], "running")
            self.assertEqual(running["stage"], "ocr")
            self.assertEqual(running["current_page"], 1)
            self.assertEqual(running["total_pages"], 3)

            pipeline.set_progress(self.pdf_id, "completed", "saving")
            completed = websocket.receive_json()
            self.assertEqual(completed["status"], "completed")

    def test_missing_cookie_is_rejected_with_unauthorized_close_code(self):
        with self.assertRaises(WebSocketDisconnect) as context:
            with self.client.websocket_connect(
                f"/api/v1/pdfs/{self.pdf_id}/extraction-progress/ws",
                headers=self._connect_headers(user_id=None),
            ) as websocket:
                websocket.receive_json()

        self.assertEqual(context.exception.code, 4401)

    def test_inactive_account_is_rejected(self):
        with self.assertRaises(WebSocketDisconnect) as context:
            with self.client.websocket_connect(
                f"/api/v1/pdfs/{self.pdf_id}/extraction-progress/ws",
                headers=self._connect_headers("inactive"),
            ) as websocket:
                websocket.receive_json()

        self.assertEqual(context.exception.code, 4403)

    def test_non_owner_is_rejected(self):
        with self.assertRaises(WebSocketDisconnect) as context:
            with self.client.websocket_connect(
                f"/api/v1/pdfs/{self.pdf_id}/extraction-progress/ws",
                headers=self._connect_headers("other"),
            ) as websocket:
                websocket.receive_json()

        self.assertEqual(context.exception.code, 4404)

    def test_disallowed_origin_is_rejected(self):
        headers = self._connect_headers()
        headers["origin"] = "http://evil.example"
        with self.assertRaises(WebSocketDisconnect) as context:
            with self.client.websocket_connect(
                f"/api/v1/pdfs/{self.pdf_id}/extraction-progress/ws",
                headers=headers,
            ) as websocket:
                websocket.receive_json()

        self.assertEqual(context.exception.code, 1008)


if __name__ == "__main__":
    unittest.main()
