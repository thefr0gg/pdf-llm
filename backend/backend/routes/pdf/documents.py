"""Uploading, listing, reading, and deleting PDFs."""

import io

from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    Response,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from backend.auth.dependency import has_scope, require_uploader, require_user
from backend.database.deps import get_db
from backend.database.tables import PdfExtraction, UploadedPdf, User
from backend.extraction_progress import extraction_progress_broker
from backend.llm.config import get_llm_config
from backend.pdf.queries import name_reviewers, readable_pdf, readable_pdf_path
from backend.pdf.uploads import storage_manager, upload_pdf_for_user
from backend.pdf_ocr import PageTooLargeError, count_pages, render_page
from backend.route_models.pdf import (
    PdfBatchUploadItem,
    PdfBatchUploadResponse,
    PdfExtractionResponse,
    PdfUploadLimitResponse,
    PdfUploadResponse,
    UploadedPdfResponse,
)

router = APIRouter(prefix="/api/v1/pdfs", tags=["pdfs"])


@router.post("", response_model=PdfUploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_pdf(
    response: Response,
    file: UploadFile = File(...),
    current_user: User = Depends(require_uploader),
    db: Session = Depends(get_db),
):
    result = await upload_pdf_for_user(
        file, current_user.matricule, db, storage_manager()
    )
    if result.duplicate:
        response.status_code = status.HTTP_200_OK
    return result


@router.get("/upload-limit", response_model=PdfUploadLimitResponse)
async def get_pdf_upload_limit(
    _user: User = Depends(require_user),
):
    return {"max_files_per_upload": get_llm_config()["max_pdf_files_per_upload"]}


@router.post("/batch", response_model=PdfBatchUploadResponse)
async def upload_pdfs(
    files: list[UploadFile] = File(...),
    current_user: User = Depends(require_uploader),
    db: Session = Depends(get_db),
):
    user_id = current_user.matricule
    max_files = get_llm_config()["max_pdf_files_per_upload"]
    if not files:
        raise HTTPException(status_code=400, detail="At least one PDF is required")
    if len(files) > max_files:
        raise HTTPException(
            status_code=400,
            detail=f"Upload no more than {max_files} PDFs at a time",
        )

    storage = storage_manager()
    results: list[PdfBatchUploadItem] = []
    for file in files:
        filename = file.filename or ""
        try:
            uploaded_pdf = await upload_pdf_for_user(file, user_id, db, storage)
            results.append(PdfBatchUploadItem(filename=filename, pdf=uploaded_pdf))
        except HTTPException as exc:
            detail = exc.detail if isinstance(exc.detail, str) else str(exc.detail)
            results.append(PdfBatchUploadItem(filename=filename, error=detail))

    return PdfBatchUploadResponse(results=results)


@router.get("", response_model=list[UploadedPdfResponse])
async def list_pdfs(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user),
):
    return (
        db.query(UploadedPdf)
        .filter(UploadedPdf.user_id == current_user.matricule)
        .order_by(UploadedPdf.created_at.desc())
        .all()
    )


@router.get(
    "/{pdf_id}/extractions",
    response_model=list[PdfExtractionResponse],
)
async def list_pdf_extractions(
    pdf_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user),
):
    readable_pdf(pdf_id, current_user, db)
    extractions = (
        db.query(PdfExtraction)
        .filter(PdfExtraction.pdf_id == pdf_id)
        .order_by(PdfExtraction.created_at.desc(), PdfExtraction.id.desc())
        .all()
    )
    name_reviewers(db, extractions)
    return extractions


@router.get("/{pdf_id}/pages")
async def get_pdf_page_count(
    pdf_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user),
):
    """For previews of documents that have no extraction yet."""
    _, path = readable_pdf_path(pdf_id, current_user, db)
    return {"page_count": await run_in_threadpool(count_pages, path)}


@router.get("/{pdf_id}/pages/{page_number}")
async def get_pdf_page_image(
    pdf_id: str,
    page_number: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user),
):
    """One page as a PNG, in the pixel space of the OCR boxes."""
    _, path = readable_pdf_path(pdf_id, current_user, db)

    def render() -> bytes:
        buffer = io.BytesIO()
        render_page(path, page_number - 1).save(buffer, format="PNG")
        return buffer.getvalue()

    try:
        content = await run_in_threadpool(render)
    except IndexError as exc:
        raise HTTPException(status_code=404, detail="Page not found") from exc
    except PageTooLargeError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    return Response(
        content,
        media_type="image/png",
        headers={"Cache-Control": "private, max-age=3600"},
    )


@router.get("/{pdf_id}")
async def download_pdf(
    pdf_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user),
):
    record, path = readable_pdf_path(pdf_id, current_user, db)

    return FileResponse(
        path,
        media_type="application/pdf",
        filename=record.original_name,
    )


@router.delete("/{pdf_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_pdf(
    pdf_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_user),
):
    pdf_query = db.query(UploadedPdf).filter(UploadedPdf.id == pdf_id)
    if not has_scope(current_user, "admin"):
        pdf_query = pdf_query.filter(UploadedPdf.user_id == current_user.matricule)
    record = pdf_query.first()
    if not record:
        raise HTTPException(status_code=404, detail="PDF not found")

    try:
        storage_manager().delete(record.stored_name)
    except FileNotFoundError:
        pass

    db.query(PdfExtraction).filter(PdfExtraction.pdf_id == pdf_id).delete(
        synchronize_session=False
    )
    db.delete(record)
    db.commit()
    extraction_progress_broker.clear(pdf_id)
