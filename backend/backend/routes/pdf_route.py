from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, File, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from backend.auth.auth import Auth
from backend.auth.dependency import get_auth
from backend.database.deps import get_db
from backend.database.tables import UploadedPdf
from backend.route_models.pdf import UploadedPdfResponse
from backend.settings import settings
from backend.storage.pdf_storage import PdfStorageManager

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
