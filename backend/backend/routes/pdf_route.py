import hashlib
import time
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request, Response, UploadFile, File, status
from fastapi.responses import FileResponse
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from backend.auth.auth import Auth
from backend.auth.dependency import get_auth
from backend.database.deps import get_db
from backend.database.tables import PdfExtraction, UploadedPdf
from backend.route_models.pdf import (
    PdfExtractionResponse,
    PdfUploadResponse,
    UploadedPdfResponse,
)
from backend.settings import settings
from backend.storage.pdf_storage import PdfStorageManager
from backend.pdf_ocr import recognize_pdf_pages
from backend.llm import chat_completion
from backend.llm.config import get_llm_config
from backend.logger import logger
from pypdf import PdfReader

pdf_router = APIRouter(prefix="/api/v1/pdfs", tags=["pdfs"])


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


@pdf_router.post("", response_model=PdfUploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_pdf(
    request: Request,
    response: Response,
    file: UploadFile = File(...),
    auth: Auth = Depends(get_auth),
    db: Session = Depends(get_db),
):
    current_user = auth.get_current_user(request)

    if not file.filename:
        raise HTTPException(status_code=400, detail="PDF filename is required")
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported")

    content = await file.read()
    storage = _storage()
    content_sha256 = hashlib.sha256(content).hexdigest()

    existing = _find_pdf_by_hash(db, current_user.matricule, content_sha256)
    if not existing:
        _backfill_pdf_hashes(db, current_user.matricule, storage)
        existing = _find_pdf_by_hash(db, current_user.matricule, content_sha256)
    if existing:
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            existing = _find_pdf_by_hash(db, current_user.matricule, content_sha256)
            if not existing:
                raise
        response.status_code = status.HTTP_200_OK
        return PdfUploadResponse.model_validate(existing).model_copy(
            update={"duplicate": True}
        )

    try:
        stored_name, _ = storage.save(file.filename, content)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    record = UploadedPdf(
        user_id=current_user.matricule,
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
        existing = _find_pdf_by_hash(db, current_user.matricule, content_sha256)
        if not existing:
            raise
        response.status_code = status.HTTP_200_OK
        return PdfUploadResponse.model_validate(existing).model_copy(
            update={"duplicate": True}
        )
    except Exception:
        db.rollback()
        storage.delete(stored_name)
        raise
    db.refresh(record)
    return record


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


@pdf_router.post("/{pdf_id}/extract", response_model=PdfExtractionResponse)
async def extract_pdf_data(
    pdf_id: str,
    request: Request,
    db: Session = Depends(get_db),
    auth: Auth = Depends(get_auth),
):
    current_user = auth.get_current_user(request)
    logger.debug("PDF extraction started: pdf_id=%s user=%s", pdf_id, current_user.matricule)
    logger.info("PDF extraction started: pdf_id=%s user=%s", pdf_id, current_user.matricule)
    record = db.query(UploadedPdf).filter(
        UploadedPdf.id == pdf_id,
        UploadedPdf.user_id == current_user.matricule,
    ).first()
    if not record:
        logger.warning("PDF extraction rejected: pdf_id=%s user=%s reason=not_found", pdf_id, current_user.matricule)
        raise HTTPException(status_code=404, detail="PDF not found")

    logger.debug("PDF record found: pdf_id=%s stored_name=%s size_bytes=%d", pdf_id, record.stored_name, record.size_bytes)

    try:
        path = _storage().get_path(record.stored_name)
    except FileNotFoundError:
        logger.warning("PDF extraction rejected: pdf_id=%s reason=file_missing stored_name=%s", pdf_id, record.stored_name)
        raise HTTPException(status_code=404, detail="PDF file not found")

    logger.debug("PDF file path resolved: pdf_id=%s path=%s", pdf_id, str(path))

    operation_started = time.perf_counter()
    try:
        reader = PdfReader(str(path))
        page_count = len(reader.pages)
        logger.info("PDF extraction file ready: pdf_id=%s pages=%d size_bytes=%d", pdf_id, page_count, record.size_bytes)
        logger.debug("PDF pages: pdf_id=%s page_count=%d", pdf_id, page_count)
    except Exception as exc:
        logger.error("PDF extraction failed while reading PDF: pdf_id=%s error=%s", pdf_id, exc, exc_info=True)
        raise HTTPException(status_code=422, detail=f"Could not read PDF: {exc}") from exc

    config = get_llm_config()
    ocr_language = config["ocr_language"]
    ocr_started = time.perf_counter()
    logger.info("PDF OCR started: pdf_id=%s language=%s pages=%d", pdf_id, ocr_language, page_count)
    logger.debug("OCR input: pdf_id=%s path=%s page_numbers=%s language=%s", pdf_id, str(path), list(range(page_count)), ocr_language)
    try:
        ocr_results = await run_in_threadpool(
            recognize_pdf_pages,
            path,
            list(range(page_count)),
            language=ocr_language,
        )
    except Exception as exc:
        logger.error("PDF OCR failed: pdf_id=%s error=%s", pdf_id, exc, exc_info=True)
        raise HTTPException(status_code=502, detail=f"PDF OCR failed: {exc}") from exc

    ocr_elapsed = time.perf_counter() - ocr_started
    logger.info("PDF OCR completed: pdf_id=%s elapsed=%.2fs", pdf_id, ocr_elapsed)
    logger.debug("OCR raw result: pdf_id=%s pages_returned=%d keys=%s", pdf_id, len(ocr_results), list(ocr_results.keys()))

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
        logger.debug("OCR page %d: pdf_id=%s chars=%d", page_number + 1, pdf_id, len(pages[page_number]))

    extracted_text = "\n\n".join(pages).strip()
    logger.debug("Combined extracted text: pdf_id=%s total_chars=%d", pdf_id, len(extracted_text))

    if not extracted_text:
        logger.warning("PDF OCR found no text: pdf_id=%s pages=%d", pdf_id, page_count)
        raise HTTPException(
            status_code=422,
            detail="OCR did not detect any text in this PDF.",
        )

    bounded_text = extracted_text[:16000]
    extraction_prompt = config["extraction_prompt"].replace("{text}", bounded_text)
    llm_started = time.perf_counter()
    logger.info("PDF LLM extraction started: pdf_id=%s model=%s text_chars=%d base_url=%s", pdf_id, config["model_name"], len(extracted_text), settings.llm_base_url)

    try:
        completion = await chat_completion(
            base_url=settings.llm_base_url,
            model=config["model_name"],
            messages=[
                {"role": "system", "content": "You extract structured data from PDFs accurately. Return only valid JSON."},
                {"role": "user", "content": extraction_prompt},
            ],
            max_tokens=2048,
            timeout_seconds=settings.llm_timeout_seconds,
        )
    except Exception as exc:
        logger.error("PDF LLM extraction failed: pdf_id=%s model=%s error=%s", pdf_id, config["model_name"], exc, exc_info=True)
        raise HTTPException(status_code=502, detail=f"LLM inference failed: {exc}") from exc

    llm_elapsed = time.perf_counter() - llm_started
    analysis = completion.content
    total_duration_ms = round((time.perf_counter() - operation_started) * 1000)
    ocr_duration_ms = round(ocr_elapsed * 1000)
    llm_duration_ms = round(llm_elapsed * 1000)
    logger.info("PDF LLM extraction completed: pdf_id=%s elapsed=%.2fs analysis_chars=%d", pdf_id, llm_elapsed, len(analysis))
    logger.debug("LLM raw response: pdf_id=%s analysis=%s", pdf_id, analysis[:500] if analysis else None)

    logger.info("PDF extraction completed: pdf_id=%s total_elapsed=%.2fs analysis_chars=%d", pdf_id, total_duration_ms / 1000, len(analysis))
    extraction = PdfExtraction(
        pdf_id=pdf_id,
        page_count=page_count,
        extracted_text=extracted_text[:16000],
        analysis=analysis,
        ocr_data=ocr_data,
        pdf_size_bytes=record.size_bytes,
        total_duration_ms=total_duration_ms,
        ocr_duration_ms=ocr_duration_ms,
        llm_duration_ms=llm_duration_ms,
        extracted_text_chars=len(extracted_text),
        analysis_chars=len(analysis),
        llm_prompt_tokens=completion.prompt_tokens,
        llm_completion_tokens=completion.completion_tokens,
        llm_model=config["model_name"],
        ocr_language=ocr_language,
    )
    db.add(extraction)
    try:
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        logger.exception("Could not save PDF extraction history: pdf_id=%s", pdf_id)
        raise HTTPException(
            status_code=500,
            detail="Could not save PDF extraction history.",
        ) from exc
    db.refresh(extraction)
    return extraction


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
    record = db.query(UploadedPdf).filter(
        UploadedPdf.id == pdf_id,
        UploadedPdf.user_id == current_user.matricule,
    ).first()
    if not record:
        raise HTTPException(status_code=404, detail="PDF not found")

    return (
        db.query(PdfExtraction)
        .filter(PdfExtraction.pdf_id == pdf_id)
        .order_by(PdfExtraction.created_at.desc(), PdfExtraction.id.desc())
        .all()
    )

@pdf_router.get("/{pdf_id}")
async def download_pdf(
    pdf_id: str,
    request: Request,
    db: Session = Depends(get_db),
    auth: Auth = Depends(get_auth),
):
    current_user = auth.get_current_user(request)
    record = db.query(UploadedPdf).filter(
        UploadedPdf.id == pdf_id,
        UploadedPdf.user_id == current_user.matricule,
    ).first()
    if not record:
        raise HTTPException(status_code=404, detail="PDF not found")

    try:
        path = _storage().get_path(record.stored_name)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="PDF file not found")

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
    record = db.query(UploadedPdf).filter(
        UploadedPdf.id == pdf_id,
        UploadedPdf.user_id == current_user.matricule,
    ).first()
    if not record:
        raise HTTPException(status_code=404, detail="PDF not found")

    try:
        _storage().delete(record.stored_name)
    except FileNotFoundError:
        pass

    db.delete(record)
    db.commit()
