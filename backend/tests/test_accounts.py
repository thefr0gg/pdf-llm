import time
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
from backend.auth.bootstrap import ensure_administrator
from backend.auth.dependency import get_auth
from backend.database.tables import (
    AuthLog,
    Base,
    PdfExtraction,
    RefreshToken,
    UploadedPdf,
    User,
)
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
    event.listen(
        engine, "connect", lambda conn, _: conn.execute("PRAGMA foreign_keys=ON")
    )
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

    def test_deleting_an_account_keeps_its_history_and_documents(self):
        stored = Path(self.storage_dir.name) / "stored.pdf"
        stored.write_bytes(b"%PDF-1.7")
        with self.sessions() as db:
            auth = Auth(db=db)
            db.get(User, "u1").password_hash = auth.hash_password("old-password")
            db.commit()
            session = auth.create_refresh_token("u1", "laptop")
            access = auth.create_access_token("u1", [])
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
            db.add(
                PdfExtraction(
                    pdf_id=pdf.id, page_count=1, extracted_text="t", analysis="{}"
                )
            )
            db.commit()

        response = self.client.delete("/api/v1/users/u1")

        self.assertEqual(response.status_code, 204, response.text)
        with self.sessions() as db:
            auth = Auth(db=db)
            user = db.get(User, "u1")
            self.assertEqual(user.deleted_by, "boss")
            self.assertIsNotNone(user.deleted_at)
            self.assertIsNone(auth.authenticate_user("u1", "old-password"))
            with self.assertRaises(HTTPException):
                auth.verify_refresh_token(session)
            with self.assertRaises(HTTPException):
                auth.get_current_user(SimpleNamespace(cookies={"access_token": access}))
            self.assertEqual(
                sorted(log.event_type for log in db.query(AuthLog)),
                ["account_deleted", "login"],
            )
            for model in (RefreshToken, UploadedPdf, PdfExtraction):
                self.assertEqual(db.query(model).count(), 1, model.__name__)
        self.assertTrue(stored.exists())
        self.assertNotIn(
            "u1",
            [u["matricule"] for u in self.client.get("/api/v1/users/").json()["items"]],
        )
        self.assertEqual(self.client.get("/api/v1/users/u1").status_code, 404)
        self.assertEqual(self.client.delete("/api/v1/users/u1").status_code, 404)

    def test_restoring_a_deleted_account_must_be_asked_for(self):
        with self.sessions() as db:
            old_token = Auth(db=db).create_access_token("u1", [])
        self.client.delete("/api/v1/users/u1")
        account = {"matricule": "u1", "password": "new-password"}

        self.assertEqual(
            self.client.post("/api/v1/users/", json=account).status_code, 409
        )
        with self.sessions() as db:
            self.assertIsNotNone(db.get(User, "u1").deleted_at)

        time.sleep(1.1)  # token times have one-second precision
        response = self.client.post(
            "/api/v1/users/", json={**account, "restore_deleted": True}
        )

        self.assertEqual(response.status_code, 201, response.text)
        with self.sessions() as db:
            self.assertIsNone(db.get(User, "u1").deleted_at)
            self.assertIsNotNone(Auth(db=db).authenticate_user("u1", "new-password"))
            with self.assertRaises(HTTPException):
                Auth(db=db).get_current_user(
                    SimpleNamespace(cookies={"access_token": old_token})
                )
            self.assertEqual(
                sorted(log.event_type for log in db.query(AuthLog)),
                ["account_deleted", "account_restored"],
            )

    def test_administrators_cannot_be_deleted(self):
        with self.sessions() as db:
            db.add(User(matricule="chief", password_hash="x", scopes="admin"))
            db.commit()

        response = self.client.delete("/api/v1/users/chief")

        self.assertEqual(response.status_code, 403, response.text)
        with self.sessions() as db:
            self.assertIsNotNone(db.get(User, "chief"))

    def test_the_only_administrator_keeps_the_role(self):
        with self.sessions() as db:
            db.add(User(matricule="chief", password_hash="x", scopes="admin"))
            db.commit()

        only = self.client.patch("/api/v1/users/chief", json={"is_admin": False})
        promoted = self.client.patch("/api/v1/users/u1", json={"is_admin": True})
        demoted = self.client.patch(
            "/api/v1/users/chief", json={"is_admin": False, "is_reviewer": True}
        )
        last = self.client.patch("/api/v1/users/u1", json={"is_admin": False})

        self.assertEqual(only.status_code, 403, only.text)
        self.assertEqual(promoted.json()["scopes"], "admin")
        self.assertEqual(demoted.json()["scopes"], "reviewer")
        self.assertEqual(last.status_code, 403, last.text)

    def test_a_restart_does_not_give_back_a_removed_admin_role(self):
        with self.sessions() as db:
            ensure_administrator(db, "root", "first-password")
            db.add(User(matricule="chief", password_hash="x", scopes="admin"))
            db.get(User, "root").scopes = ""
            db.commit()

            ensure_administrator(db, "root", "first-password")
            self.assertEqual(db.get(User, "root").scopes, "")

            # With no active administrator left, it is the way back in.
            db.get(User, "chief").is_active = False
            db.commit()
            ensure_administrator(db, "root", "first-password")
            self.assertEqual(db.get(User, "root").scopes, "admin")
            self.assertEqual(
                [log.event_type for log in db.query(AuthLog)], ["admin_recovered"]
            )

    def test_recovering_a_deleted_account_ends_its_old_access(self):
        with self.sessions() as db:
            auth = Auth(db=db)
            ensure_administrator(db, "root", "first-password")
            session = auth.create_refresh_token("root", "laptop")
            access = auth.create_access_token("root", [])
            root = db.get(User, "root")
            root.password_hash = auth.hash_password("their-own-password")
            root.is_active = False
            root.deleted_at = root.created_at
            db.commit()

            time.sleep(1.1)  # token times have one-second precision
            ensure_administrator(db, "root", "operator-password")

            self.assertIsNone(auth.authenticate_user("root", "their-own-password"))
            self.assertIsNotNone(auth.authenticate_user("root", "operator-password"))
            with self.assertRaises(HTTPException):
                auth.verify_refresh_token(session)
            with self.assertRaises(HTTPException):
                auth.get_current_user(SimpleNamespace(cookies={"access_token": access}))

    def test_accounts_cannot_be_created_without_signing_in(self):
        app = FastAPI()
        app.include_router(auth_route.auth_router)
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/auth/register",
                json={"matricule": "intruder", "password": "long-enough"},
            )

        self.assertEqual(response.status_code, 404, response.text)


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
