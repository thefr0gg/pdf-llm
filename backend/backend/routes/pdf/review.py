"""Reviewers and admins checking extractions."""

from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session
from starlette.datastructures import State

from backend.auth.dependency import require_reviewer
from backend.database.deps import get_db
from backend.database.tables import PdfExtraction, UploadedPdf, User
from backend.llm.extraction_schema import LLMExtractionData
from backend.logger import logger
from backend.pdf.queries import (
    latest_extraction_ids,
    name_reviewers,
    review_item,
    review_rows,
)
from backend.rag import index_record
from backend.route_models.pdf import (
    PdfExtractionResponse,
    PdfReviewOverviewResponse,
    PdfReviewQueueItem,
    PdfReviewRequest,
)
from backend.settings import settings

router = APIRouter(prefix="/api/v1/pdfs", tags=["pdfs"])


def _index_review(
    app_state: State,
    pdf_id: str,
    user_id: str,
    analysis: LLMExtractionData,
    ocr_pages: list,
) -> None:
    """Pass a verified result on to later documents. Runs after the response."""
    try:
        chunks = index_record(
            app_state.db_sessionmaker,
            pdf_id=pdf_id,
            user_id=user_id,
            analysis=analysis,
            ocr_pages=ocr_pages,
            verified=True,
        )
        logger.info("Verified record indexed: pdf_id=%s chunks=%s", pdf_id, chunks)
    except Exception:
        # The review is saved; reindexing can pass it on later.
        logger.exception("PDF RAG update after review failed: pdf_id=%s", pdf_id)


@router.get("/review-queue", response_model=list[PdfReviewQueueItem])
async def get_review_queue(
    reviewed: bool = Query(default=False),
    db: Session = Depends(get_db),
    _user: User = Depends(require_reviewer),
):
    """List each PDF's latest extraction, awaiting review or already verified."""
    ranked = latest_extraction_ids(db)
    rows = (
        review_rows(db)
        .join(ranked, PdfExtraction.id == ranked.c.id)
        .filter(
            ranked.c.position == 1,
            PdfExtraction.reviewed_at.is_not(None)
            if reviewed
            else PdfExtraction.reviewed_at.is_(None),
        )
        .order_by(PdfExtraction.created_at.desc())
        .limit(100)
        .all()
    )
    return [review_item(row) for row in rows]


@router.get("/review-overview", response_model=PdfReviewOverviewResponse)
async def get_review_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_reviewer),
):
    """What is waiting to be checked, and what the caller has already checked."""
    ranked = latest_extraction_ids(db)
    pending = (
        review_rows(db)
        .join(ranked, PdfExtraction.id == ranked.c.id)
        .filter(ranked.c.position == 1, PdfExtraction.reviewed_at.is_(None))
    )
    # Includes results later replaced by a new extraction: the work was done.
    mine = review_rows(db).filter(PdfExtraction.reviewed_by == current_user.matricule)
    week_ago = datetime.now(UTC) - timedelta(days=7)

    return PdfReviewOverviewResponse(
        pending_total=pending.count(),
        reviewed_total=mine.count(),
        reviewed_last_7_days=mine.filter(PdfExtraction.reviewed_at >= week_ago).count(),
        # The longest-waiting come first.
        pending=[
            review_item(row)
            for row in pending.order_by(PdfExtraction.created_at.asc()).limit(10)
        ],
        reviewed=[
            review_item(row)
            for row in mine.order_by(PdfExtraction.reviewed_at.desc()).limit(10)
        ],
    )


@router.put(
    "/{pdf_id}/extractions/{extraction_id}/review",
    response_model=PdfExtractionResponse,
)
async def review_extraction(
    pdf_id: str,
    extraction_id: str,
    payload: PdfReviewRequest,
    request: Request,
    background: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_reviewer),
):
    extraction = (
        db.query(PdfExtraction)
        .filter(
            PdfExtraction.id == extraction_id,
            PdfExtraction.pdf_id == pdf_id,
        )
        .first()
    )
    if not extraction:
        raise HTTPException(status_code=404, detail="Extraction not found")

    analysis = LLMExtractionData.model_validate(
        payload.model_dump(exclude={"corrected_pages"})
    )
    if payload.corrected_pages is not None:
        if len(payload.corrected_pages) != extraction.page_count:
            raise HTTPException(status_code=422, detail="Send the text of every page")
        # PostgreSQL cannot hold NUL characters.
        cleaned = [page.replace("\x00", "") for page in payload.corrected_pages]
        original = [page.get("text", "") for page in extraction.ocr_data or []]
        # Null again when the reviewer went back to what the OCR read.
        extraction.corrected_pages = None if cleaned == original else cleaned
    extraction.corrected_analysis = analysis.model_dump_json(indent=2)
    extraction.reviewed_by = current_user.matricule
    extraction.reviewed_at = datetime.now(UTC)
    db.commit()
    db.refresh(extraction)

    # Pass the fixes on to later documents, unless a newer extraction has
    # replaced this one.
    newest = latest_extraction_ids(db)
    latest_id = (
        db.query(newest.c.id)
        .filter(newest.c.pdf_id == pdf_id, newest.c.position == 1)
        .scalar()
    )
    if settings.rag_enabled and latest_id == extraction.id:
        # Embedding can take seconds, so the reviewer does not wait for it.
        background.add_task(
            _index_review,
            request.app.state,
            pdf_id,
            db.get(UploadedPdf, pdf_id).user_id,
            analysis,
            extraction.ocr_data or [],
        )
    name_reviewers(db, [extraction])
    return extraction
