import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.auth.auth import Auth
from backend.auth.dependency import get_auth
from backend.database.tables import AuthLog, Base, PdfExtraction, RefreshToken, UploadedPdf, User
from backend.routes import user_route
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


if __name__ == "__main__":
    unittest.main()
