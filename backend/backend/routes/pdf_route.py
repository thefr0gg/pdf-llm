import asyncio
import contextlib
import hashlib
import io
import math
import time
from collections import Counter
from datetime import datetime, timedelta, timezone
from functools import wraps
from pathlib import Path
from typing import Any, Literal

import httpx
from fastapi import (
    APIRouter,
    Body,
    Depends,
    File,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
    WebSocket,
    WebSocketDisconnect,
    status,
)
from fastapi.responses import FileResponse
from pydantic import ValidationError
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from backend.auth.auth import Auth
from backend.auth.dependency import get_auth
from backend.database.deps import get_db
from backend.database.tables import PdfExtraction, UploadedPdf, User
from backend.extraction_progress import extraction_progress_broker
from backend.route_models.pdf import (
    PdfBatchUploadItem,
    PdfBatchUploadResponse,
    PdfExtractionProgressEvent,
    PdfExtractionRequest,
    PdfExtractionResponse,
    PdfExtractionStage,
    PdfOverviewResponse,
    PdfReviewOverviewResponse,
    PdfReviewQueueItem,
    PdfReviewRequest,
    PdfUploadLimitResponse,
    PdfUploadResponse,
    UploadedPdfResponse,
)
from backend.settings import settings
from backend.storage.pdf_storage import PdfStorageManager
from backend.llm import chat_completion
from backend.llm.config import get_llm_config
from backend.llm.extraction_schema import (
    LLM_EXTRACTION_RESPONSE_FORMAT,
    LLMExtractionData,
)
from backend.extraction import (
    MAX_OUTPUT_TOKENS,
    TEMPERATURES,
    build_messages,
    chat_template_kwargs_for_model,
    merge_extractions,
    split_document,
)
from backend.logger import logger
from backend.pdf_ocr import PageTooLargeError, recognize_pdf_pages, render_page
from backend.rag import (
    ReferencePassage,
    drop_copied_values,
    index_record,
    prepare_rag_context,
    restore_printed_amounts,
)
from backend.resource_monitor import ProcessResourceMonitor
from pypdf import PdfReader

pdf_router = APIRouter(prefix="/api/v1/pdfs", tags=["pdfs"])


async def _ask_model(
    document_part: str,
    *,
    config: dict[str, Any],
    custom_prompt: str,
    references: list[ReferencePassage],
    part_number: int,
    part_count: int,
):
    """The model's answer for one part of a document.

    A cut-off answer is retried at the next temperature, then once without the
    reference examples: they can draw out a far longer answer, and retrieval
    must never be what fails an extraction.
    """
    for examples in [references, []] if references else [[]]:
        for temperature in TEMPERATURES:
            completion = await chat_completion(
                base_url=settings.llm_base_url,
                model=config["model_name"],
                messages=build_messages(
                    document_part,
                    extraction_prompt=config["extraction_prompt"],
                    custom_prompt=custom_prompt,
                    references=examples,
                    part_number=part_number,
                    part_count=part_count,
                ),
                temperature=temperature,
                max_tokens=MAX_OUTPUT_TOKENS,
                timeout_seconds=settings.llm_timeout_seconds,
                # A continuation would restart the constrained JSON grammar,
                # so a cut-off answer cannot be stitched back together.
                max_continuations=0,
                response_format=LLM_EXTRACTION_RESPONSE_FORMAT,
                chat_template_kwargs=chat_template_kwargs_for_model(
                    config["model_name"]
                ),
            )
            if completion.finish_reason != "length":
                return completion
        if examples:
            logger.warning(
                "LLM answer cut off; retrying without references: part=%d", part_number
            )
    return completion


def _set_extraction_progress(
    pdf_id: str,
    status: Literal["running", "completed", "failed"],
    stage: PdfExtractionStage | None = None,
    current_page: int | None = None,
    total_pages: int | None = None,
) -> PdfExtractionProgressEvent:
    """Publish an extraction progress update to WebSocket subscribers.

    This wrapper keeps the pipeline code readable while delegating all state
    and cross-thread WebSocket fan-out to the shared progress broker.
    """

    return extraction_progress_broker.set_progress(
        pdf_id=pdf_id,
        status=status,
        stage=stage,
        current_page=current_page,
        total_pages=total_pages,
    )


def _ensure_progress_terminal(handler):
    """Ensure an extraction that crashes unexpectedly emits a terminal event.

    Most pipeline failures explicitly publish a ``failed`` event before raising
    an HTTPException. This guard covers unexpected exceptions and request
    cancellation so a subscriber cannot remain stuck on a ``running`` stage.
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
                _set_extraction_progress(pdf_id, "failed")

    return wrapper


def _can_review(user: User) -> bool:
    """Reviewers and admins may read and verify anyone's extractions."""
    return bool({"admin", "reviewer"} & set(user.scopes.split(",")))


def _ensure_can_upload(user: User) -> None:
    """Reviewers check other people's documents; they do not add their own."""
    scopes = set(user.scopes.split(","))
    if "reviewer" in scopes and "admin" not in scopes:
        raise HTTPException(status_code=403, detail="Reviewers cannot upload documents")


def _latest_extraction_ids(db: Session):
    """Each PDF's extractions numbered from the newest (``position`` 1)."""
    return db.query(
        PdfExtraction.id.label("id"),
        PdfExtraction.pdf_id.label("pdf_id"),
        func.row_number()
        .over(
            partition_by=PdfExtraction.pdf_id,
            order_by=(PdfExtraction.created_at.desc(), PdfExtraction.id.desc()),
        )
        .label("position"),
    ).subquery()


def _review_rows(db: Session):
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


def _review_item(row) -> PdfReviewQueueItem:
    return PdfReviewQueueItem(
        pdf_id=row.pdf_id,
        extraction_id=row.id,
        original_name=row.original_name,
        uploader_name=" ".join(
            name for name in (row.first_name, row.family_name) if name
        )
        or row.matricule,
        extracted_at=row.created_at,
        reviewed_by=row.reviewed_by,
        reviewed_at=row.reviewed_at,
    )


def _storage() -> PdfStorageManager:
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


def _average_ocr_confidence(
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


async def _upload_pdf_for_user(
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


@pdf_router.post(
    "", response_model=PdfUploadResponse, status_code=status.HTTP_201_CREATED
)
async def upload_pdf(
    request: Request,
    response: Response,
    file: UploadFile = File(...),
    auth: Auth = Depends(get_auth),
    db: Session = Depends(get_db),
):
    current_user = auth.get_current_user(request)
    _ensure_can_upload(current_user)
    storage = _storage()
    result = await _upload_pdf_for_user(file, current_user.matricule, db, storage)
    if result.duplicate:
        response.status_code = status.HTTP_200_OK
    return result


@pdf_router.get("/upload-limit", response_model=PdfUploadLimitResponse)
async def get_pdf_upload_limit(
    request: Request,
    auth: Auth = Depends(get_auth),
):
    auth.get_current_user(request)
    return {"max_files_per_upload": get_llm_config()["max_pdf_files_per_upload"]}


@pdf_router.post("/batch", response_model=PdfBatchUploadResponse)
async def upload_pdfs(
    request: Request,
    files: list[UploadFile] = File(...),
    auth: Auth = Depends(get_auth),
    db: Session = Depends(get_db),
):
    current_user = auth.get_current_user(request)
    _ensure_can_upload(current_user)
    user_id = current_user.matricule
    max_files = get_llm_config()["max_pdf_files_per_upload"]
    if not files:
        raise HTTPException(status_code=400, detail="At least one PDF is required")
    if len(files) > max_files:
        raise HTTPException(
            status_code=400,
            detail=f"Upload no more than {max_files} PDFs at a time",
        )

    storage = _storage()
    results: list[PdfBatchUploadItem] = []
    for file in files:
        filename = file.filename or ""
        try:
            uploaded_pdf = await _upload_pdf_for_user(file, user_id, db, storage)
            results.append(PdfBatchUploadItem(filename=filename, pdf=uploaded_pdf))
        except HTTPException as exc:
            detail = exc.detail if isinstance(exc.detail, str) else str(exc.detail)
            results.append(PdfBatchUploadItem(filename=filename, error=detail))

    return PdfBatchUploadResponse(results=results)


@pdf_router.get("", response_model=list[UploadedPdfResponse])
async def list_pdfs(
    request: Request,
    db: Session = Depends(get_db),
    auth: Auth = Depends(get_auth),
):
    current_user = auth.get_current_user(request)
    return (
        db.query(UploadedPdf)
        .filter(UploadedPdf.user_id == current_user.matricule)
        .order_by(UploadedPdf.created_at.desc())
        .all()
    )


@pdf_router.get("/overview", response_model=PdfOverviewResponse)
async def get_pdf_overview(
    request: Request,
    limit: int = Query(default=10, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    search: str | None = Query(default=None, max_length=255),
    user_id: str | None = Query(default=None, max_length=320),
    db: Session = Depends(get_db),
    auth: Auth = Depends(get_auth),
):
    current_user = auth.get_current_user(request)
    # Only admins oversee everyone here; reviewers have /review-overview.
    sees_all = "admin" in current_user.scopes.split(",")

    pdf_query = db.query(UploadedPdf, User).join(
        User, User.matricule == UploadedPdf.user_id
    )
    stats_query = db.query(
        func.count(UploadedPdf.id),
        func.coalesce(func.sum(UploadedPdf.size_bytes), 0),
    )
    counts_query = db.query(
        User.matricule,
        User.first_name,
        User.family_name,
        User.scopes,
        func.count(UploadedPdf.id).label("upload_count"),
    ).join(UploadedPdf, UploadedPdf.user_id == User.matricule)

    if not sees_all:
        pdf_query = pdf_query.filter(UploadedPdf.user_id == current_user.matricule)
        stats_query = stats_query.filter(UploadedPdf.user_id == current_user.matricule)
        counts_query = counts_query.filter(
            UploadedPdf.user_id == current_user.matricule
        )

    if search and search.strip():
        escaped_search = (
            search.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        )
        pdf_query = pdf_query.filter(
            UploadedPdf.original_name.ilike(f"%{escaped_search}%", escape="\\")
        )
    if user_id:
        pdf_query = pdf_query.filter(UploadedPdf.user_id == user_id)

    total, total_size_bytes = stats_query.one()
    filtered_total = pdf_query.count()
    user_counts = (
        counts_query.group_by(
            User.matricule, User.first_name, User.family_name, User.scopes
        )
        .order_by(func.count(UploadedPdf.id).desc(), User.matricule.asc())
        .all()
    )
    pdf_rows = (
        pdf_query.order_by(UploadedPdf.created_at.desc(), UploadedPdf.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )

    newest = _latest_extraction_ids(db)
    status_query = (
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
    if not sees_all:
        status_query = status_query.filter(
            UploadedPdf.user_id == current_user.matricule
        )
    documents, extracted, verified = status_query.one()

    pdf_ids = [pdf.id for pdf, _ in pdf_rows]
    latest_extractions: dict[str, PdfExtraction] = {}
    if pdf_ids:
        ranked_extractions = (
            db.query(
                PdfExtraction.id.label("id"),
                func.row_number()
                .over(
                    partition_by=PdfExtraction.pdf_id,
                    order_by=(PdfExtraction.created_at.desc(), PdfExtraction.id.desc()),
                )
                .label("position"),
            )
            .filter(PdfExtraction.pdf_id.in_(pdf_ids))
            .subquery()
        )
        extractions = (
            db.query(PdfExtraction)
            .join(ranked_extractions, PdfExtraction.id == ranked_extractions.c.id)
            .filter(ranked_extractions.c.position == 1)
            .all()
        )
        latest_extractions = {
            extraction.pdf_id: extraction for extraction in extractions
        }

    items = []
    for pdf, uploader in pdf_rows:
        latest = latest_extractions.get(pdf.id)
        display_name = (
            " ".join(
                name for name in (uploader.first_name, uploader.family_name) if name
            )
            or uploader.matricule
        )
        items.append(
            {
                "id": pdf.id,
                "user_id": pdf.user_id,
                "uploader_name": display_name,
                "uploader_is_admin": "admin" in uploader.scopes.split(","),
                "original_name": pdf.original_name,
                "content_type": pdf.content_type,
                "size_bytes": pdf.size_bytes,
                "content_sha256": pdf.content_sha256,
                "created_at": pdf.created_at,
                "status": (
                    "not_extracted"
                    if latest is None
                    else "verified"
                    if latest.reviewed_at
                    else "pending"
                ),
                "ocr_duration_ms": latest.ocr_duration_ms if latest else None,
                "ocr_process_cpu_time_ms": (
                    latest.ocr_process_cpu_time_ms if latest else None
                ),
                "ocr_process_peak_rss_bytes": (
                    latest.ocr_process_peak_rss_bytes if latest else None
                ),
                "ocr_process_peak_rss_delta_bytes": (
                    latest.ocr_process_peak_rss_delta_bytes if latest else None
                ),
                "average_ocr_confidence": (
                    _average_ocr_confidence(latest.ocr_data) if latest else None
                ),
            }
        )

    return {
        "items": items,
        "uploads_by_user": [
            {
                "user_id": matricule,
                "display_name": " ".join(
                    name for name in (first_name, family_name) if name
                )
                or matricule,
                "is_admin": "admin" in scopes.split(","),
                "upload_count": upload_count,
            }
            for matricule, first_name, family_name, scopes, upload_count in user_counts
        ],
        "status_counts": {
            "not_extracted": documents - extracted,
            "pending": extracted - verified,
            "verified": verified,
        },
        "total": total,
        "filtered_total": filtered_total,
        "total_size_bytes": total_size_bytes,
        "limit": limit,
        "offset": offset,
    }


@pdf_router.get("/review-queue", response_model=list[PdfReviewQueueItem])
async def get_review_queue(
    request: Request,
    reviewed: bool = Query(default=False),
    db: Session = Depends(get_db),
    auth: Auth = Depends(get_auth),
):
    """List each PDF's latest extraction, awaiting review or already verified."""
    if not _can_review(auth.get_current_user(request)):
        raise HTTPException(status_code=403, detail="Insufficient permissions")

    ranked = _latest_extraction_ids(db)
    rows = (
        _review_rows(db)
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
    return [_review_item(row) for row in rows]


@pdf_router.get("/review-overview", response_model=PdfReviewOverviewResponse)
async def get_review_overview(
    request: Request,
    db: Session = Depends(get_db),
    auth: Auth = Depends(get_auth),
):
    """What is waiting to be checked, and what the caller has already checked."""
    current_user = auth.get_current_user(request)
    if not _can_review(current_user):
        raise HTTPException(status_code=403, detail="Insufficient permissions")

    ranked = _latest_extraction_ids(db)
    pending = (
        _review_rows(db)
        .join(ranked, PdfExtraction.id == ranked.c.id)
        .filter(ranked.c.position == 1, PdfExtraction.reviewed_at.is_(None))
    )
    # Includes results later replaced by a new extraction: the work was done.
    mine = _review_rows(db).filter(PdfExtraction.reviewed_by == current_user.matricule)
    week_ago = datetime.now(timezone.utc) - timedelta(days=7)

    return PdfReviewOverviewResponse(
        pending_total=pending.count(),
        reviewed_total=mine.count(),
        reviewed_last_7_days=mine.filter(PdfExtraction.reviewed_at >= week_ago).count(),
        # The longest-waiting come first.
        pending=[
            _review_item(row)
            for row in pending.order_by(PdfExtraction.created_at.asc()).limit(10)
        ],
        reviewed=[
            _review_item(row)
            for row in mine.order_by(PdfExtraction.reviewed_at.desc()).limit(10)
        ],
    )


@pdf_router.put(
    "/{pdf_id}/extractions/{extraction_id}/review",
    response_model=PdfExtractionResponse,
)
async def review_extraction(
    pdf_id: str,
    extraction_id: str,
    payload: PdfReviewRequest,
    request: Request,
    db: Session = Depends(get_db),
    auth: Auth = Depends(get_auth),
):
    current_user = auth.get_current_user(request)
    if not _can_review(current_user):
        raise HTTPException(status_code=403, detail="Insufficient permissions")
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
    extraction.reviewed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(extraction)

    # Pass the fixes on to later documents, unless a newer extraction has
    # replaced this one.
    newest = _latest_extraction_ids(db)
    latest_id = (
        db.query(newest.c.id)
        .filter(newest.c.pdf_id == pdf_id, newest.c.position == 1)
        .scalar()
    )
    if settings.rag_enabled and latest_id == extraction.id:
        try:
            await run_in_threadpool(
                index_record,
                request.app.state.db_sessionmaker,
                pdf_id=pdf_id,
                user_id=db.get(UploadedPdf, pdf_id).user_id,
                analysis=analysis,
                ocr_pages=extraction.ocr_data or [],
                verified=True,
            )
        except Exception:
            # The review is saved; reindexing can pass it on later.
            logger.exception("PDF RAG update after review failed: pdf_id=%s", pdf_id)
    return extraction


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


@pdf_router.post(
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
    auth: Auth = Depends(get_auth),
):
    current_user = auth.get_current_user(request)
    logger.debug(
        "PDF extraction started: pdf_id=%s user=%s", pdf_id, current_user.matricule
    )
    logger.info(
        "PDF extraction started: pdf_id=%s user=%s", pdf_id, current_user.matricule
    )
    record = (
        db.query(UploadedPdf)
        .filter(
            UploadedPdf.id == pdf_id,
            UploadedPdf.user_id == current_user.matricule,
        )
        .first()
    )
    if not record:
        logger.warning(
            "PDF extraction rejected: pdf_id=%s user=%s reason=not_found",
            pdf_id,
            current_user.matricule,
        )
        raise HTTPException(status_code=404, detail="PDF not found")

    logger.debug(
        "PDF record found: pdf_id=%s stored_name=%s size_bytes=%d",
        pdf_id,
        record.stored_name,
        record.size_bytes,
    )
    _set_extraction_progress(pdf_id, "running", "reading_pdf")

    try:
        path = _storage().get_path(record.stored_name)
    except FileNotFoundError:
        _set_extraction_progress(pdf_id, "failed", "reading_pdf")
        logger.warning(
            "PDF extraction rejected: pdf_id=%s reason=file_missing stored_name=%s",
            pdf_id,
            record.stored_name,
        )
        raise HTTPException(status_code=404, detail="PDF file not found")

    logger.debug("PDF file path resolved: pdf_id=%s path=%s", pdf_id, str(path))

    operation_started = time.perf_counter()
    try:
        reader = PdfReader(str(path))
        page_count = len(reader.pages)
        logger.info(
            "PDF extraction file ready: pdf_id=%s pages=%d size_bytes=%d",
            pdf_id,
            page_count,
            record.size_bytes,
        )
        logger.debug("PDF pages: pdf_id=%s page_count=%d", pdf_id, page_count)
    except Exception as exc:
        _set_extraction_progress(pdf_id, "failed", "reading_pdf")
        logger.error(
            "PDF extraction failed while reading PDF: pdf_id=%s error=%s",
            pdf_id,
            exc,
            exc_info=True,
        )
        raise HTTPException(
            status_code=422, detail=f"Could not read PDF: {exc}"
        ) from exc

    if page_count > settings.pdf_max_pages:
        _set_extraction_progress(pdf_id, "failed", "reading_pdf")
        raise HTTPException(
            status_code=422,
            detail=f"This PDF has {page_count} pages; the limit is {settings.pdf_max_pages}.",
        )

    config = get_llm_config()
    ocr_language = config["ocr_language"]
    ocr_started = time.perf_counter()
    _set_extraction_progress(
        pdf_id,
        "running",
        "initializing_ocr",
        current_page=0,
        total_pages=page_count,
    )
    logger.info(
        "PDF OCR started: pdf_id=%s language=%s pages=%d",
        pdf_id,
        ocr_language,
        page_count,
    )
    logger.debug(
        "OCR input: pdf_id=%s path=%s page_numbers=%s language=%s",
        pdf_id,
        str(path),
        list(range(page_count)),
        ocr_language,
    )

    def report_ocr_progress(current_page: int, total_pages: int) -> None:
        _set_extraction_progress(
            pdf_id,
            "running",
            "ocr",
            current_page=current_page,
            total_pages=total_pages,
        )

    with ProcessResourceMonitor() as resource_monitor:
        try:
            ocr_results = await run_in_threadpool(
                recognize_pdf_pages,
                path,
                list(range(page_count)),
                language=ocr_language,
                progress_callback=report_ocr_progress,
            )
        except PageTooLargeError as exc:
            _set_extraction_progress(pdf_id, "failed", "ocr")
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        except Exception as exc:
            _set_extraction_progress(pdf_id, "failed", "initializing_ocr")
            logger.error(
                "PDF OCR failed: pdf_id=%s error=%s", pdf_id, exc, exc_info=True
            )
            raise HTTPException(
                status_code=502, detail=f"PDF OCR failed: {exc}"
            ) from exc

    ocr_elapsed = time.perf_counter() - ocr_started
    resource_usage = resource_monitor.usage
    logger.info("PDF OCR completed: pdf_id=%s elapsed=%.2fs", pdf_id, ocr_elapsed)
    logger.info(
        "PDF OCR resource usage: pdf_id=%s process_cpu_time_ms=%s peak_rss_bytes=%s peak_rss_delta_bytes=%s",
        pdf_id,
        resource_usage.cpu_time_ms,
        resource_usage.peak_rss_bytes,
        resource_usage.peak_rss_delta_bytes,
    )
    logger.debug(
        "OCR raw result: pdf_id=%s pages_returned=%d keys=%s",
        pdf_id,
        len(ocr_results),
        list(ocr_results.keys()),
    )

    _set_extraction_progress(
        pdf_id,
        "running",
        "preparing_text",
        current_page=page_count,
        total_pages=page_count,
    )
    ocr_data = [
        {
            "page": page_number + 1,
            **ocr_results.get(
                page_number,
                {"text": "", "predictions": []},
            ),
        }
        for page_number in range(page_count)
    ]
    pages = [page["text"] for page in ocr_data]
    for page_number in range(page_count):
        logger.debug(
            "OCR page %d: pdf_id=%s chars=%d",
            page_number + 1,
            pdf_id,
            len(pages[page_number]),
        )

    extracted_text = "\n\n".join(pages).strip()
    logger.debug(
        "Combined extracted text: pdf_id=%s total_chars=%d", pdf_id, len(extracted_text)
    )

    if not extracted_text:
        _set_extraction_progress(pdf_id, "failed", "preparing_text")
        logger.warning("PDF OCR found no text: pdf_id=%s pages=%d", pdf_id, page_count)
        raise HTTPException(
            status_code=422,
            detail="OCR did not detect any text in this PDF.",
        )

    # The whole document reaches the model; long ones are split into parts.
    document_parts = split_document(
        [page.get("marked_text") or page["text"] for page in ocr_data],
        settings.rag_document_char_budget,
    )
    if len(document_parts) > settings.llm_max_document_parts:
        _set_extraction_progress(pdf_id, "failed", "preparing_text")
        raise HTTPException(
            status_code=422, detail="This PDF has too much text to process."
        )

    document_ocr_confidence = _average_ocr_confidence(ocr_data)

    rag_started = time.perf_counter()
    rag_context = None
    if settings.rag_enabled:
        _set_extraction_progress(
            pdf_id,
            "running",
            "retrieval",
            current_page=page_count,
            total_pages=page_count,
        )
        logger.info("PDF RAG retrieval started: pdf_id=%s", pdf_id)
        try:
            rag_context = await run_in_threadpool(
                prepare_rag_context,
                request.app.state.db_sessionmaker,
                pages=ocr_data,
                exclude_pdf_id=pdf_id,
            )
        except Exception as exc:
            # Extraction must not fail because retrieval is unavailable; fall
            # back to the plain truncated-text prompt.
            logger.exception(
                "PDF RAG retrieval failed; falling back to truncated text: pdf_id=%s error=%s",
                pdf_id,
                exc,
            )
            rag_context = None

    if rag_context is not None:
        logger.info(
            "PDF RAG context ready: pdf_id=%s references=%d elapsed=%.2fs",
            pdf_id,
            len(rag_context.references),
            time.perf_counter() - rag_started,
        )
    references = rag_context.references if rag_context is not None else []
    custom_prompt = (
        payload.custom_prompt.strip() if payload and payload.custom_prompt else ""
    )
    llm_started = time.perf_counter()
    _set_extraction_progress(
        pdf_id,
        "running",
        "llm",
        current_page=page_count,
        total_pages=page_count,
    )
    logger.info(
        "PDF LLM extraction started: pdf_id=%s model=%s text_chars=%d parts=%d base_url=%s",
        pdf_id,
        config["model_name"],
        len(extracted_text),
        len(document_parts),
        settings.llm_base_url,
    )

    part_results: list[LLMExtractionData] = []
    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    for part_number, document_part in enumerate(document_parts, start=1):
        try:
            completion = await _ask_model(
                document_part,
                config=config,
                custom_prompt=custom_prompt,
                references=references,
                part_number=part_number,
                part_count=len(document_parts),
            )
        except httpx.TimeoutException as exc:
            _set_extraction_progress(pdf_id, "failed", "llm")
            logger.error(
                "PDF LLM extraction timed out: pdf_id=%s model=%s timeout_seconds=%d error=%s",
                pdf_id,
                config["model_name"],
                settings.llm_timeout_seconds,
                exc,
                exc_info=True,
            )
            raise HTTPException(
                status_code=504,
                detail=(
                    "The local LLM did not respond within the configured timeout. "
                    "Increase LLM_TIMEOUT_SECONDS if prompt processing is slow."
                ),
            ) from exc
        except Exception as exc:
            _set_extraction_progress(pdf_id, "failed", "llm")
            logger.error(
                "PDF LLM extraction failed: pdf_id=%s model=%s error=%s",
                pdf_id,
                config["model_name"],
                exc,
                exc_info=True,
            )
            raise HTTPException(
                status_code=502, detail=f"LLM inference failed: {exc}"
            ) from exc

        logger.info(
            "PDF LLM part completed: pdf_id=%s part=%d/%d finish_reason=%s",
            pdf_id,
            part_number,
            len(document_parts),
            completion.finish_reason,
        )
        if not completion.content.strip():
            _set_extraction_progress(pdf_id, "failed", "llm")
            logger.error(
                "PDF LLM returned no visible answer: pdf_id=%s finish_reason=%s completion_tokens=%s",
                pdf_id,
                completion.finish_reason,
                completion.completion_tokens,
            )
            raise HTTPException(
                status_code=502,
                detail="The LLM returned an empty answer. Check its output limit and reasoning settings.",
            )
        if completion.finish_reason == "length":
            _set_extraction_progress(pdf_id, "failed", "llm")
            raise HTTPException(
                status_code=502,
                detail="The LLM answer was cut off. Lower RAG_DOCUMENT_CHAR_BUDGET or raise LLAMA_CTX_SIZE.",
            )
        try:
            part_results.append(
                LLMExtractionData.model_validate_json(completion.content)
            )
        except ValidationError as exc:
            _set_extraction_progress(pdf_id, "failed", "llm")
            logger.error(
                "PDF LLM response did not match the required schema: pdf_id=%s finish_reason=%s validation_errors=%d",
                pdf_id,
                completion.finish_reason,
                exc.error_count(),
            )
            raise HTTPException(
                status_code=502,
                detail="The LLM response did not match the required extraction JSON format.",
            ) from exc
        if completion.prompt_tokens is not None:
            prompt_tokens = (prompt_tokens or 0) + completion.prompt_tokens
        if completion.completion_tokens is not None:
            completion_tokens = (completion_tokens or 0) + completion.completion_tokens

    llm_elapsed = time.perf_counter() - llm_started
    total_duration_ms = round((time.perf_counter() - operation_started) * 1000)
    ocr_duration_ms = round(ocr_elapsed * 1000)
    llm_duration_ms = round(llm_elapsed * 1000)
    merged = restore_printed_amounts(merge_extractions(part_results), ocr_data)
    if references:
        merged, copied = drop_copied_values(merged, ocr_data, references)
        if copied:
            logger.info(
                "PDF values copied from references removed: pdf_id=%s count=%d fields=%s",
                pdf_id,
                len(copied),
                dict(Counter(field for field, _ in copied)),
            )
    analysis = merged.model_dump_json(indent=2)
    logger.info(
        "PDF LLM extraction completed: pdf_id=%s elapsed=%.2fs analysis_chars=%d",
        pdf_id,
        llm_elapsed,
        len(analysis),
    )

    rag_duration_ms: int | None = None
    rag_indexed_chunks: int | None = None
    if settings.rag_enabled:
        _set_extraction_progress(
            pdf_id,
            "running",
            "indexing",
            current_page=page_count,
            total_pages=page_count,
        )
        logger.info("PDF RAG indexing started: pdf_id=%s", pdf_id)
        try:
            rag_indexed_chunks = await run_in_threadpool(
                index_record,
                request.app.state.db_sessionmaker,
                pdf_id=pdf_id,
                user_id=current_user.matricule,
                analysis=merged,
                ocr_pages=ocr_data,
                verified=False,
                ocr_avg_confidence=document_ocr_confidence,
            )
        except Exception as exc:
            # The extraction itself is complete and valid; corpus indexing is
            # best-effort so a vector-store hiccup cannot lose results.
            logger.exception(
                "PDF RAG indexing failed: pdf_id=%s error=%s",
                pdf_id,
                exc,
            )
        rag_duration_ms = round((time.perf_counter() - rag_started) * 1000)
        logger.info(
            "PDF RAG indexing completed: pdf_id=%s indexed_chunks=%s elapsed_ms=%s",
            pdf_id,
            rag_indexed_chunks,
            rag_duration_ms,
        )

    logger.info(
        "PDF extraction completed: pdf_id=%s total_elapsed=%.2fs analysis_chars=%d",
        pdf_id,
        total_duration_ms / 1000,
        len(analysis),
    )
    _set_extraction_progress(
        pdf_id,
        "running",
        "saving",
        current_page=page_count,
        total_pages=page_count,
    )
    extraction = PdfExtraction(
        pdf_id=pdf_id,
        page_count=page_count,
        extracted_text=extracted_text[:16000],
        analysis=analysis,
        ocr_data=ocr_data,
        pdf_size_bytes=record.size_bytes,
        total_duration_ms=total_duration_ms,
        ocr_duration_ms=ocr_duration_ms,
        ocr_process_cpu_time_ms=resource_usage.cpu_time_ms,
        ocr_process_peak_rss_bytes=resource_usage.peak_rss_bytes,
        ocr_process_peak_rss_delta_bytes=resource_usage.peak_rss_delta_bytes,
        llm_duration_ms=llm_duration_ms,
        extracted_text_chars=len(extracted_text),
        analysis_chars=len(analysis),
        llm_prompt_tokens=prompt_tokens,
        llm_completion_tokens=completion_tokens,
        llm_model=config["model_name"],
        ocr_language=ocr_language,
        rag_reference_count=(
            len(rag_context.references) if rag_context is not None else None
        ),
        rag_reference_docs=(
            len({passage.pdf_id for passage in rag_context.references})
            if rag_context is not None
            else None
        ),
        rag_indexed_chunks=rag_indexed_chunks,
        rag_duration_ms=rag_duration_ms,
    )
    db.add(extraction)
    try:
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        _set_extraction_progress(pdf_id, "failed", "saving")
        logger.exception("Could not save PDF extraction history: pdf_id=%s", pdf_id)
        raise HTTPException(
            status_code=500,
            detail="Could not save PDF extraction history.",
        ) from exc
    db.refresh(extraction)
    _set_extraction_progress(
        pdf_id,
        "completed",
        "saving",
        current_page=page_count,
        total_pages=page_count,
    )
    return extraction


def _allowed_websocket_origins() -> set[str]:
    """Return normalized origins allowed to open authenticated WebSockets."""

    return {
        origin.strip().rstrip("/")
        for origin in settings.cors_origins.split(",")
        if origin.strip()
    }


def _authorize_progress_socket(
    websocket: WebSocket,
    pdf_id: str,
) -> tuple[str | None, int, str]:
    """Authenticate and authorize a progress WebSocket during its handshake.

    The database session is opened and closed inside this function so a
    long-lived WebSocket does not keep a database connection checked out.
    Returns ``(user_id, close_code, reason)``; a ``None`` user ID means the
    handshake should be rejected with the supplied close code/reason.
    """

    session_factory = websocket.app.state.db_sessionmaker
    with session_factory() as db:
        auth = Auth(db=db)
        try:
            user = auth.get_current_user(websocket)
        except HTTPException as exc:
            if exc.status_code == status.HTTP_403_FORBIDDEN:
                return None, 4403, "forbidden"
            return None, 4401, "unauthorized"

        record = (
            db.query(UploadedPdf.id)
            .filter(
                UploadedPdf.id == pdf_id,
                UploadedPdf.user_id == user.matricule,
            )
            .first()
        )
        if record is None:
            return None, 4404, "not_found"
        return user.matricule, 0, ""


async def _wait_for_progress_socket_disconnect(websocket: WebSocket) -> None:
    """Wait until the client closes the connection or disconnects."""

    try:
        while True:
            message = await websocket.receive()
            if message["type"] == "websocket.disconnect":
                return
    except WebSocketDisconnect:
        return
    except RuntimeError:
        # Starlette raises RuntimeError if receive() is called after the
        # connection has already been closed.
        return


@pdf_router.websocket("/{pdf_id}/extraction-progress/ws")
async def stream_pdf_extraction_progress(websocket: WebSocket, pdf_id: str) -> None:
    """Stream extraction pipeline progress for a single PDF over WebSocket.

    The server sends an initial snapshot immediately after accepting the
    connection, then pushes every stage/page update until a terminal
    ``completed`` or ``failed`` event is sent.
    """

    # WebSockets do not use CORS preflight, so explicitly reject browser
    # handshakes from origins outside the configured allowlist.
    origin = websocket.headers.get("origin")
    if origin and origin.rstrip("/") not in _allowed_websocket_origins():
        logger.warning(
            "PDF extraction progress socket rejected: pdf_id=%s origin=%s",
            pdf_id,
            origin,
        )
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    user_id, close_code, reason = await run_in_threadpool(
        _authorize_progress_socket,
        websocket,
        pdf_id,
    )
    if user_id is None:
        logger.warning(
            "PDF extraction progress socket unauthorized: pdf_id=%s reason=%s",
            pdf_id,
            reason,
        )
        # Accepting before closing lets the browser observe the custom close
        # code and distinguish an expired session from other failures.
        await websocket.accept()
        await websocket.close(code=close_code, reason=reason)
        return

    await websocket.accept()
    queue, snapshot = extraction_progress_broker.subscribe(pdf_id)
    logger.debug(
        "PDF extraction progress socket connected: pdf_id=%s user=%s",
        pdf_id,
        user_id,
    )
    disconnect_task = asyncio.create_task(
        _wait_for_progress_socket_disconnect(websocket)
    )
    try:
        await websocket.send_json(snapshot.model_dump(mode="json"))
        while True:
            event_task = asyncio.create_task(queue.get())
            done, _ = await asyncio.wait(
                {event_task, disconnect_task},
                return_when=asyncio.FIRST_COMPLETED,
            )
            if disconnect_task in done:
                event_task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await event_task
                break

            event = event_task.result()
            await websocket.send_json(event.model_dump(mode="json"))
            if event.status in ("completed", "failed"):
                with contextlib.suppress(RuntimeError):
                    await websocket.close(code=status.WS_1000_NORMAL_CLOSURE)
                break
    except WebSocketDisconnect:
        pass
    except RuntimeError:
        # The peer may disconnect between receiving an event and sending it.
        pass
    finally:
        disconnect_task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await disconnect_task
        extraction_progress_broker.unsubscribe(pdf_id, queue)
        logger.debug(
            "PDF extraction progress socket disconnected: pdf_id=%s user=%s",
            pdf_id,
            user_id,
        )


@pdf_router.get(
    "/{pdf_id}/extractions",
    response_model=list[PdfExtractionResponse],
)
async def list_pdf_extractions(
    pdf_id: str,
    request: Request,
    db: Session = Depends(get_db),
    auth: Auth = Depends(get_auth),
):
    current_user = auth.get_current_user(request)
    pdf_query = db.query(UploadedPdf).filter(UploadedPdf.id == pdf_id)
    if not _can_review(current_user):
        pdf_query = pdf_query.filter(UploadedPdf.user_id == current_user.matricule)
    record = pdf_query.first()
    if not record:
        raise HTTPException(status_code=404, detail="PDF not found")

    return (
        db.query(PdfExtraction)
        .filter(PdfExtraction.pdf_id == pdf_id)
        .order_by(PdfExtraction.created_at.desc(), PdfExtraction.id.desc())
        .all()
    )


def _readable_pdf_path(
    pdf_id: str, user: User, db: Session
) -> tuple[UploadedPdf, Path]:
    """Return a PDF the user owns or may review, or raise 404."""
    pdf_query = db.query(UploadedPdf).filter(UploadedPdf.id == pdf_id)
    if not _can_review(user):
        pdf_query = pdf_query.filter(UploadedPdf.user_id == user.matricule)
    record = pdf_query.first()
    if not record:
        raise HTTPException(status_code=404, detail="PDF not found")

    try:
        return record, _storage().get_path(record.stored_name)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="PDF file not found")


@pdf_router.get("/{pdf_id}/pages/{page_number}")
async def get_pdf_page_image(
    pdf_id: str,
    page_number: int,
    request: Request,
    db: Session = Depends(get_db),
    auth: Auth = Depends(get_auth),
):
    """One page as a PNG, in the pixel space of the OCR boxes."""
    current_user = auth.get_current_user(request)
    _, path = _readable_pdf_path(pdf_id, current_user, db)

    def render() -> bytes:
        buffer = io.BytesIO()
        render_page(path, page_number - 1).save(buffer, format="PNG")
        return buffer.getvalue()

    try:
        content = await run_in_threadpool(render)
    except IndexError:
        raise HTTPException(status_code=404, detail="Page not found")
    except PageTooLargeError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    return Response(
        content,
        media_type="image/png",
        headers={"Cache-Control": "private, max-age=3600"},
    )


@pdf_router.get("/{pdf_id}")
async def download_pdf(
    pdf_id: str,
    request: Request,
    db: Session = Depends(get_db),
    auth: Auth = Depends(get_auth),
):
    current_user = auth.get_current_user(request)
    record, path = _readable_pdf_path(pdf_id, current_user, db)

    return FileResponse(
        path,
        media_type="application/pdf",
        filename=record.original_name,
    )


@pdf_router.delete("/{pdf_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_pdf(
    pdf_id: str,
    request: Request,
    db: Session = Depends(get_db),
    auth: Auth = Depends(get_auth),
):
    current_user = auth.get_current_user(request)
    pdf_query = db.query(UploadedPdf).filter(UploadedPdf.id == pdf_id)
    if "admin" not in current_user.scopes.split(","):
        pdf_query = pdf_query.filter(UploadedPdf.user_id == current_user.matricule)
    record = pdf_query.first()
    if not record:
        raise HTTPException(status_code=404, detail="PDF not found")

    try:
        _storage().delete(record.stored_name)
    except FileNotFoundError:
        pass

    db.query(PdfExtraction).filter(PdfExtraction.pdf_id == pdf_id).delete(
        synchronize_session=False
    )
    db.delete(record)
    db.commit()
    extraction_progress_broker.clear(pdf_id)
