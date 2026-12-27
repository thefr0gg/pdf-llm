"""Starting an extraction."""

from collections import Counter
from functools import wraps

from fastapi import APIRouter, Body, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from backend.auth.auth import Auth
from backend.auth.dependency import get_auth, require_user
from backend.database.deps import get_db
from backend.database.tables import UploadedPdf, User
from backend.extraction_progress import extraction_progress_broker
from backend.llm.config import get_llm_config
from backend.logger import logger
from backend.pdf.pipeline import ExtractionError, run_extraction, set_progress
from backend.route_models.pdf import PdfExtractionRequest, PdfExtractionResponse

router = APIRouter(prefix="/api/v1/pdfs", tags=["pdfs"])

# Extractions in progress per matricule; like the progress broker, this assumes
# a single worker process.
_active_extractions: Counter[str] = Counter()


async def _extraction_slot(request: Request, auth: Auth = Depends(get_auth)):
    """Hold one of the user's extraction slots for the length of the request."""
    user_id = auth.get_current_user(request).matricule
    limit = get_llm_config()["max_pdf_files_per_upload"]
    if _active_extractions[user_id] >= limit:
        raise HTTPException(
            status_code=429,
            detail=f"You already have {limit} extractions in progress. Wait for one to finish.",
        )
    _active_extractions[user_id] += 1
    try:
        yield
    finally:
        _active_extractions[user_id] -= 1
        if not _active_extractions[user_id]:
            del _active_extractions[user_id]


def _ensure_progress_terminal(handler):
    """Ensure an extraction that crashes unexpectedly emits a terminal event.

    Expected failures publish ``failed`` with their stage. This guard covers
    unexpected exceptions and request cancellation so a subscriber cannot remain
    stuck on a ``running`` stage.
    """

    @wraps(handler)
    async def wrapper(*args, **kwargs):
        pdf_id = kwargs.get("pdf_id") or (args[0] if args else None)
        try:
            return await handler(*args, **kwargs)
        finally:
            if isinstance(pdf_id, str) and extraction_progress_broker.is_running(
                pdf_id
            ):
                set_progress(pdf_id, "failed")

    return wrapper


@router.post(
    "/{pdf_id}/extract",
    response_model=PdfExtractionResponse,
    dependencies=[Depends(_extraction_slot)],
)
@_ensure_progress_terminal
async def extract_pdf_data(
    pdf_id: str,
    request: Request,
    payload: PdfExtractionRequest | None = Body(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user),
):
    user_id = current_user.matricule
    logger.info("PDF extraction started: pdf_id=%s user=%s", pdf_id, user_id)
    record = (
        db.query(UploadedPdf)
        .filter(UploadedPdf.id == pdf_id, UploadedPdf.user_id == user_id)
        .first()
    )
    if not record:
        logger.warning(
            "PDF extraction rejected: pdf_id=%s user=%s reason=not_found",
            pdf_id,
            user_id,
        )
        raise HTTPException(status_code=404, detail="PDF not found")

    custom_prompt = (
        payload.custom_prompt.strip() if payload and payload.custom_prompt else ""
    )
    try:
        return await run_extraction(
            db, request.app.state, record, user_id, custom_prompt
        )
    except ExtractionError as exc:
        set_progress(pdf_id, "failed", exc.stage)
        logger.warning(
            "PDF extraction failed: pdf_id=%s stage=%s status=%d",
            pdf_id,
            exc.stage,
            exc.status_code,
        )
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc
