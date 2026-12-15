from datetime import datetime

from pydantic import BaseModel


class PdfExtractionResponse(BaseModel):
    id: str
    pdf_id: str
    page_count: int
    extracted_text: str
    analysis: str
    created_at: datetime

    class Config:
        from_attributes = True


class UploadedPdfResponse(BaseModel):
    id: str
    user_id: str
    original_name: str
    content_type: str
    size_bytes: int
    content_sha256: str | None
    created_at: datetime

    class Config:
        from_attributes = True


class PdfUploadResponse(UploadedPdfResponse):
    duplicate: bool = False
