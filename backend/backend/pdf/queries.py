"""Database reads shared by the PDF routes and the extraction pipeline."""

import math
from pathlib import Path
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.auth.dependency import can_review
from backend.database.tables import PdfExtraction, UploadedPdf, User
from backend.pdf.uploads import storage_manager
from backend.route_models.pdf import PdfReviewQueueItem


def display_name(account) -> str:
    """First and family name, or the matricule when neither is set."""
    names = (account.first_name, account.family_name)
    return " ".join(name for name in names if name) or account.matricule


def name_reviewers(db: Session, extractions: list[PdfExtraction]) -> None:
    """Set ``reviewer_name`` on each extraction, for the response."""
    matricules = {item.reviewed_by for item in extractions if item.reviewed_by}
    names = {}
    if matricules:
        accounts = db.query(User).filter(User.matricule.in_(matricules))
        names = {account.matricule: display_name(account) for account in accounts}
    for item in extractions:
        item.reviewer_name = names.get(item.reviewed_by, item.reviewed_by)


def latest_extraction_ids(db: Session, pdf_ids: list[str] | None = None):
    """Each PDF's extractions numbered from the newest (``position`` 1)."""
    ranked = db.query(
        PdfExtraction.id.label("id"),
        PdfExtraction.pdf_id.label("pdf_id"),
        func.row_number()
        .over(
            partition_by=PdfExtraction.pdf_id,
            order_by=(PdfExtraction.created_at.desc(), PdfExtraction.id.desc()),
        )
        .label("position"),
    )
    if pdf_ids is not None:
        ranked = ranked.filter(PdfExtraction.pdf_id.in_(pdf_ids))
    return ranked.subquery()


def latest_extractions(db: Session, pdf_ids: list[str]) -> dict[str, PdfExtraction]:
    """The newest extraction of each of these PDFs that has one."""
    if not pdf_ids:
        return {}
    ranked = latest_extraction_ids(db, pdf_ids)
    rows = (
        db.query(PdfExtraction)
        .join(ranked, PdfExtraction.id == ranked.c.id)
        .filter(ranked.c.position == 1)
        .all()
    )
    return {extraction.pdf_id: extraction for extraction in rows}


def readable_pdf(pdf_id: str, user: User, db: Session) -> UploadedPdf:
    """A PDF the user owns or may review, or raise 404."""
    query = db.query(UploadedPdf).filter(UploadedPdf.id == pdf_id)
    if not can_review(user):
        query = query.filter(UploadedPdf.user_id == user.matricule)
    record = query.first()
    if not record:
        raise HTTPException(status_code=404, detail="PDF not found")
    return record


def readable_pdf_path(pdf_id: str, user: User, db: Session) -> tuple[UploadedPdf, Path]:
    record = readable_pdf(pdf_id, user, db)
    try:
        return record, storage_manager().get_path(record.stored_name)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail="PDF file not found") from exc


def review_rows(db: Session):
    """Extractions joined with what a review list shows about them."""
    return (
        db.query(
            PdfExtraction.pdf_id,
            PdfExtraction.id,
            PdfExtraction.created_at,
            PdfExtraction.reviewed_by,
            PdfExtraction.reviewed_at,
            UploadedPdf.original_name,
            User.matricule,
            User.first_name,
            User.family_name,
        )
        .join(UploadedPdf, UploadedPdf.id == PdfExtraction.pdf_id)
        .join(User, User.matricule == UploadedPdf.user_id)
    )


def review_item(row) -> PdfReviewQueueItem:
    return PdfReviewQueueItem(
        pdf_id=row.pdf_id,
        extraction_id=row.id,
        original_name=row.original_name,
        uploader_name=display_name(row),
        extracted_at=row.created_at,
        reviewed_by=row.reviewed_by,
        reviewed_at=row.reviewed_at,
    )


def average_ocr_confidence(
    ocr_data: list[dict[str, Any]] | None,
) -> float | None:
    scores: list[float] = []
    for page in ocr_data or []:
        if not isinstance(page, dict):
            continue
        predictions = page.get("predictions")
        if not isinstance(predictions, list):
            continue
        for prediction in predictions:
            if not isinstance(prediction, dict):
                continue
            result = prediction.get("res", prediction)
            if not isinstance(result, dict):
                continue
            raw_scores = result.get("rec_scores")
            if not isinstance(raw_scores, list):
                continue
            scores.extend(
                float(score)
                for score in raw_scores
                if isinstance(score, (int, float))
                and not isinstance(score, bool)
                and math.isfinite(score)
                and 0 <= score <= 1
            )
    return sum(scores) / len(scores) if scores else None
