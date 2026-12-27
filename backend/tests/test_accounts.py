import asyncio
import unittest
from datetime import timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.auth.auth import Auth
from backend.auth.dependency import get_auth
from backend.database.tables import AuthLog, Base, PdfExtraction, RefreshToken, UploadedPdf, User
from backend.route_models import RegisterRequest
from backend.routes import auth_route, user_route
from backend.settings import settings


class AdminAuth(Auth):
    def get_current_user(self, request):
        return SimpleNamespace(matricule="boss", scopes="admin")


def make_sessions():
    """An in-memory database that enforces foreign keys, as PostgreSQL does."""
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    event.listen(engine, "connect", lambda conn, _: conn.execute("PRAGMA foreign_keys=ON"))
    Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine, expire_on_commit=False)
    with sessions() as db:
        db.add(User(matricule="u1", password_hash="x"))
        db.commit()
    return sessions


class AccountDeletionTests(unittest.TestCase):
    def setUp(self):
        self.storage_dir = TemporaryDirectory()
        self.addCleanup(self.storage_dir.cleanup)
        original = settings.pdf_storage_dir
        settings.pdf_storage_dir = self.storage_dir.name
        self.addCleanup(setattr, settings, "pdf_storage_dir", original)
        self.sessions = make_sessions()
        db = self.sessions()
        self.addCleanup(db.close)
        app = FastAPI()
        app.include_router(user_route.user_router)
        app.dependency_overrides[get_auth] = lambda: AdminAuth(db=db)
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def test_deleting_a_signed_in_user_removes_their_records_and_files(self):
        stored = Path(self.storage_dir.name) / "stored.pdf"
        stored.write_bytes(b"%PDF-1.7")
        with self.sessions() as db:
            auth = Auth(db=db)
            auth.create_refresh_token("u1", "laptop")
            auth.log_auth_event("u1", "login", "127.0.0.1", "test")
            pdf = UploadedPdf(
                user_id="u1",
                original_name="a.pdf",
                stored_name=stored.name,
                content_type="application/pdf",
                size_bytes=8,
            )
            db.add(pdf)
            db.commit()
            db.add(PdfExtraction(pdf_id=pdf.id, page_count=1, extracted_text="t", analysis="{}"))
            db.commit()

        response = self.client.delete("/api/v1/users/u1")

        self.assertEqual(response.status_code, 204, response.text)
        with self.sessions() as db:
            for model in (User, RefreshToken, AuthLog, UploadedPdf, PdfExtraction):
                self.assertEqual(db.query(model).count(), 0, model.__name__)
        self.assertFalse(stored.exists())

    def test_administrators_cannot_be_deleted(self):
        with self.sessions() as db:
            db.add(User(matricule="chief", password_hash="x", scopes="admin"))
            db.commit()

        response = self.client.delete("/api/v1/users/chief")

        self.assertEqual(response.status_code, 403, response.text)
        with self.sessions() as db:
            self.assertIsNotNone(db.get(User, "chief"))

    def test_the_public_cannot_register_the_bootstrap_matricule(self):
        db = self.sessions()
        self.addCleanup(db.close)
        payload = RegisterRequest(matricule="root", password="long-enough")
        with patch.object(settings, "bootstrap_admin_matricule", "root"):
            with self.assertRaises(HTTPException) as caught:
                asyncio.run(auth_route.register(payload, auth=Auth(db=db)))

        self.assertEqual(caught.exception.status_code, 400)
        self.assertIsNone(db.get(User, "root"))


class RefreshTokenReplayTests(unittest.TestCase):
    def setUp(self):
        self.db = make_sessions()()
        self.addCleanup(self.db.close)
        self.auth = Auth(db=self.db)

    def test_replaying_a_rotated_token_ends_only_that_session(self):
        stolen = self.auth.create_refresh_token("u1", "laptop")
        other = self.auth.create_refresh_token("u1", "phone")
        latest = self.auth.rotate_refresh_token(self.auth.rotate_refresh_token(stolen))

        with patch("backend.auth.auth.REUSE_GRACE", timedelta(0)):
            with self.assertRaises(HTTPException) as caught:
                self.auth.rotate_refresh_token(stolen)

        self.assertEqual(caught.exception.detail, "Token reuse detected")
        with self.assertRaises(HTTPException):
            self.auth.verify_refresh_token(latest)
        self.auth.verify_refresh_token(other)

    def test_a_simultaneous_refresh_does_not_end_the_session(self):
        first = self.auth.create_refresh_token("u1", "laptop")
        latest = self.auth.rotate_refresh_token(first)

        with self.assertRaises(HTTPException):
            self.auth.rotate_refresh_token(first)

        self.auth.verify_refresh_token(latest)

    def test_a_revoked_session_does_not_end_others(self):
        ended = self.auth.create_refresh_token("u1", "laptop")
        other = self.auth.create_refresh_token("u1", "phone")
        self.auth.revoke_refresh_token(self.auth.verify_refresh_token(ended).token_id)

        with patch("backend.auth.auth.REUSE_GRACE", timedelta(0)):
            with self.assertRaises(HTTPException):
                self.auth.rotate_refresh_token(ended)

        self.auth.verify_refresh_token(other)


if __name__ == "__main__":
    unittest.main()
