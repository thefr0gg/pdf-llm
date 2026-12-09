from datetime import datetime

from pydantic import BaseModel


class PdfExtractionResponse(BaseModel):
    pdf_id: str
    page_count: int
    extracted_text: str
    analysis: str


class UploadedPdfResponse(BaseModel):
    id: str
    user_id: str
    original_name: str
    content_type: str
    size_bytes: int
    created_at: datetime

    class Config:
        from_attributes = True
