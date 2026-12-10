from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, File, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from backend.auth.auth import Auth
from backend.auth.dependency import get_auth
from backend.database.deps import get_db
from backend.database.tables import UploadedPdf
from backend.route_models.pdf import UploadedPdfResponse, PdfExtractionResponse
from backend.settings import settings
from backend.storage.pdf_storage import PdfStorageManager
from backend.pdf_ocr import recognize_pdf_pages
from backend.llm import chat_completion
from backend.llm.config import get_llm_config
from backend.logger import logger
from pypdf import PdfReader
import time

pdf_router = APIRouter(prefix="/api/v1/pdfs", tags=["pdfs"])


def _storage() -> PdfStorageManager:
    return PdfStorageManager(settings.pdf_storage_dir, settings.pdf_max_bytes)


@pdf_router.post("", response_model=UploadedPdfResponse, status_code=status.HTTP_201_CREATED)
async def upload_pdf(
    request: Request,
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
    )
    db.add(record)
    try:
        db.commit()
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
    logger.info("PDF extraction started: pdf_id=%s user=%s", pdf_id, current_user.matricule)
    record = db.query(UploadedPdf).filter(
        UploadedPdf.id == pdf_id,
        UploadedPdf.user_id == current_user.matricule,
    ).first()
    if not record:
        logger.warning("PDF extraction rejected: pdf_id=%s user=%s reason=not_found", pdf_id, current_user.matricule)
        raise HTTPException(status_code=404, detail="PDF not found")

    try:
        path = _storage().get_path(record.stored_name)
    except FileNotFoundError:
        logger.warning("PDF extraction rejected: pdf_id=%s reason=file_missing stored_name=%s", pdf_id, record.stored_name)
        raise HTTPException(status_code=404, detail="PDF file not found")

    try:
        reader = PdfReader(str(path))
        page_count = len(reader.pages)
        logger.info("PDF extraction file ready: pdf_id=%s pages=%d size_bytes=%d", pdf_id, page_count, record.size_bytes)
    except Exception as exc:
        logger.error("PDF extraction failed while reading PDF: pdf_id=%s error=%s", pdf_id, exc, exc_info=True)
        raise HTTPException(status_code=422, detail=f"Could not read PDF: {exc}") from exc

    ocr_started = time.perf_counter()
    logger.info("PDF OCR started: pdf_id=%s language=%s", pdf_id, settings.pdf_ocr_language)
    try:
        ocr_text = await run_in_threadpool(
            recognize_pdf_pages,
            path,
            list(range(page_count)),
            language=settings.pdf_ocr_language,
        )
    except Exception as exc:
        logger.error("PDF OCR failed: pdf_id=%s error=%s", pdf_id, exc, exc_info=True)
        raise HTTPException(status_code=502, detail=f"PDF OCR failed: {exc}") from exc

    logger.info("PDF OCR completed: pdf_id=%s elapsed=%.2fs", pdf_id, time.perf_counter() - ocr_started)
    pages = [ocr_text.get(page_number, "") for page_number in range(page_count)]
    extracted_text = "\n\n".join(pages).strip()
    if not extracted_text:
        logger.warning("PDF extraction found no text: pdf_id=%s pages=%d", pdf_id, page_count)
        raise HTTPException(
            status_code=422,
            detail="PaddleOCR did not detect any text in this PDF.",
        )

    bounded_text = extracted_text[:16000]
    prompt = (
        "Extract the useful structured information from this PDF text. "
        "Return concise JSON with keys for title, authors, dates, organizations, "
        "amounts, identifiers, and any other important fields. "
        "Use null for missing values.\n\nPDF TEXT:\n" + bounded_text
    )
    config = get_llm_config()
    llm_started = time.perf_counter()
    logger.info("PDF LLM extraction started: pdf_id=%s model=%s text_chars=%d", pdf_id, config["model_name"], len(extracted_text))

    try:
        analysis = await chat_completion(
            base_url=settings.llm_base_url,
            model=config["model_name"],
            messages=[
                {"role": "system", "content": "You extract structured data from PDFs accurately. Return only valid JSON."},
                {"role": "user", "content": prompt},
            ],
            max_tokens=2048,
            timeout_seconds=settings.llm_timeout_seconds,
        )
    except Exception as exc:
        logger.error("PDF LLM extraction failed: pdf_id=%s model=%s error=%s", pdf_id, config["model_name"], exc, exc_info=True)
        raise HTTPException(status_code=502, detail=f"LLM inference failed: {exc}") from exc

    logger.info("PDF extraction completed: pdf_id=%s elapsed=%.2fs analysis_chars=%d", pdf_id, time.perf_counter() - llm_started, len(analysis))
    return PdfExtractionResponse(
        pdf_id=pdf_id,
        page_count=page_count,
        extracted_text=extracted_text[:16000],
        analysis=analysis,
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
