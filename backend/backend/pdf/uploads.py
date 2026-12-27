"""Storing uploaded PDFs, one copy per user and content."""

import hashlib
from pathlib import Path

from fastapi import HTTPException, UploadFile
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.database.tables import UploadedPdf
from backend.logger import logger
from backend.route_models.pdf import PdfUploadResponse
from backend.settings import settings
from backend.storage.pdf_storage import PdfStorageManager


def storage_manager() -> PdfStorageManager:
    return PdfStorageManager(settings.pdf_storage_dir, settings.pdf_max_bytes)


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as pdf_file:
        for chunk in iter(lambda: pdf_file.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _backfill_pdf_hashes(
    db: Session,
    user_id: str,
    storage: PdfStorageManager,
) -> None:
    records = (
        db.query(UploadedPdf)
        .filter(
            UploadedPdf.user_id == user_id,
            UploadedPdf.content_sha256.is_(None),
        )
        .all()
    )
    known_hashes = {
        digest
        for (digest,) in db.query(UploadedPdf.content_sha256)
        .filter(
            UploadedPdf.user_id == user_id,
            UploadedPdf.content_sha256.is_not(None),
        )
        .all()
    }

    for record in records:
        try:
            path = storage.get_path(record.stored_name)
        except FileNotFoundError:
            logger.warning(
                "Could not backfill PDF hash because stored file is missing: pdf_id=%s",
                record.id,
            )
            continue

        digest = _sha256_file(path)
        if digest not in known_hashes:
            record.content_sha256 = digest
            known_hashes.add(digest)


def _find_pdf_by_hash(db: Session, user_id: str, digest: str) -> UploadedPdf | None:
    return (
        db.query(UploadedPdf)
        .filter(
            UploadedPdf.user_id == user_id,
            UploadedPdf.content_sha256 == digest,
        )
        .first()
    )


async def upload_pdf_for_user(
    file: UploadFile,
    user_id: str,
    db: Session,
    storage: PdfStorageManager,
) -> PdfUploadResponse:
    if not file.filename:
        raise HTTPException(status_code=400, detail="PDF filename is required")
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported")

    content = await file.read()
    content_sha256 = hashlib.sha256(content).hexdigest()

    existing = _find_pdf_by_hash(db, user_id, content_sha256)
    if not existing:
        _backfill_pdf_hashes(db, user_id, storage)
        existing = _find_pdf_by_hash(db, user_id, content_sha256)
    if existing:
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            existing = _find_pdf_by_hash(db, user_id, content_sha256)
            if not existing:
                raise
        return PdfUploadResponse.model_validate(existing).model_copy(
            update={"duplicate": True}
        )

    try:
        stored_name, _ = storage.save(file.filename, content)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    record = UploadedPdf(
        user_id=user_id,
        original_name=file.filename[:255],
        stored_name=stored_name,
        content_type="application/pdf",
        size_bytes=len(content),
        content_sha256=content_sha256,
    )
    db.add(record)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        storage.delete(stored_name)
        existing = _find_pdf_by_hash(db, user_id, content_sha256)
        if not existing:
            raise
        return PdfUploadResponse.model_validate(existing).model_copy(
            update={"duplicate": True}
        )
    except Exception:
        db.rollback()
        storage.delete(stored_name)
        raise
    db.refresh(record)
    return PdfUploadResponse.model_validate(record)
