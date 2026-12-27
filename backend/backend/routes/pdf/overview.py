"""The overview page's list of documents and counts."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlalchemy.orm import Query as DbQuery
from sqlalchemy.orm import Session

from backend.auth.dependency import has_scope, require_user
from backend.database.deps import get_db
from backend.database.tables import PdfExtraction, UploadedPdf, User
from backend.pdf.queries import (
    average_ocr_confidence,
    display_name,
    latest_extraction_ids,
    latest_extractions,
)
from backend.route_models.pdf import PdfOverviewResponse

router = APIRouter(prefix="/api/v1/pdfs", tags=["pdfs"])


def _matching_name(query: DbQuery, search: str) -> DbQuery:
    escaped = search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return query.filter(UploadedPdf.original_name.ilike(f"%{escaped}%", escape="\\"))


def _uploads_by_user(db: Session, owner: str | None) -> list[dict]:
    query = db.query(
        User.matricule,
        User.first_name,
        User.family_name,
        User.scopes,
        func.count(UploadedPdf.id).label("upload_count"),
    ).join(UploadedPdf, UploadedPdf.user_id == User.matricule)
    if owner:
        query = query.filter(UploadedPdf.user_id == owner)
    rows = (
        query.group_by(User.matricule, User.first_name, User.family_name, User.scopes)
        .order_by(func.count(UploadedPdf.id).desc(), User.matricule.asc())
        .all()
    )
    return [
        {
            "user_id": row.matricule,
            "display_name": display_name(row),
            "is_admin": has_scope(row, "admin"),
            "upload_count": row.upload_count,
        }
        for row in rows
    ]


def _status_counts(db: Session, owner: str | None) -> dict[str, int]:
    newest = latest_extraction_ids(db)
    query = (
        db.query(
            func.count(UploadedPdf.id),
            func.count(PdfExtraction.id),
            func.count(PdfExtraction.reviewed_at),
        )
        .outerjoin(
            newest,
            (newest.c.pdf_id == UploadedPdf.id) & (newest.c.position == 1),
        )
        .outerjoin(PdfExtraction, PdfExtraction.id == newest.c.id)
    )
    if owner:
        query = query.filter(UploadedPdf.user_id == owner)
    documents, extracted, verified = query.one()
    return {
        "not_extracted": documents - extracted,
        "pending": extracted - verified,
        "verified": verified,
    }


def _item(pdf: UploadedPdf, uploader: User, latest: PdfExtraction | None) -> dict:
    if latest is None:
        status = "not_extracted"
    else:
        status = "verified" if latest.reviewed_at else "pending"
    metrics = (
        "ocr_duration_ms",
        "ocr_process_cpu_time_ms",
        "ocr_process_peak_rss_bytes",
        "ocr_process_peak_rss_delta_bytes",
    )
    return {
        "id": pdf.id,
        "user_id": pdf.user_id,
        "uploader_name": display_name(uploader),
        "uploader_is_admin": has_scope(uploader, "admin"),
        "original_name": pdf.original_name,
        "content_type": pdf.content_type,
        "size_bytes": pdf.size_bytes,
        "content_sha256": pdf.content_sha256,
        "created_at": pdf.created_at,
        "status": status,
        **{name: getattr(latest, name) if latest else None for name in metrics},
        "average_ocr_confidence": (
            average_ocr_confidence(latest.ocr_data) if latest else None
        ),
    }


@router.get("/overview", response_model=PdfOverviewResponse)
async def get_pdf_overview(
    limit: int = Query(default=10, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    search: str | None = Query(default=None, max_length=255),
    user_id: str | None = Query(default=None, max_length=320),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user),
):
    # Only admins oversee everyone here; reviewers have /review-overview.
    owner = None if has_scope(current_user, "admin") else current_user.matricule

    pdfs = db.query(UploadedPdf, User).join(User, User.matricule == UploadedPdf.user_id)
    totals = db.query(
        func.count(UploadedPdf.id),
        func.coalesce(func.sum(UploadedPdf.size_bytes), 0),
    )
    if owner:
        pdfs = pdfs.filter(UploadedPdf.user_id == owner)
        totals = totals.filter(UploadedPdf.user_id == owner)
    if search and search.strip():
        pdfs = _matching_name(pdfs, search.strip())
    if user_id:
        pdfs = pdfs.filter(UploadedPdf.user_id == user_id)

    total, total_size_bytes = totals.one()
    rows = (
        pdfs.order_by(UploadedPdf.created_at.desc(), UploadedPdf.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    latest = latest_extractions(db, [pdf.id for pdf, _ in rows])

    return {
        "items": [_item(pdf, uploader, latest.get(pdf.id)) for pdf, uploader in rows],
        "uploads_by_user": _uploads_by_user(db, owner),
        "status_counts": _status_counts(db, owner),
        "total": total,
        "filtered_total": pdfs.count(),
        "total_size_bytes": total_size_bytes,
        "limit": limit,
        "offset": offset,
    }
