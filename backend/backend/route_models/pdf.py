from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field

from backend.llm.extraction_schema import LLMExtractionData


class PdfExtractionRequest(BaseModel):
    custom_prompt: str | None = Field(default=None, max_length=2000)


class PdfOcrPageData(BaseModel):
    page: int
    text: str
    predictions: list[dict[str, Any]]
    # Null on results saved before rows were rebuilt.
    low_confidence: list[str] | None = None


class PdfReviewRequest(LLMExtractionData):
    """The corrected analysis and, if it was edited, the OCR text page by page."""

    corrected_pages: list[Annotated[str, Field(max_length=100_000)]] | None = None


class PdfExtractionResponse(BaseModel):
    id: str
    pdf_id: str
    page_count: int
    extracted_text: str
    analysis: str
    ocr_data: list[PdfOcrPageData] | None = None
    pdf_size_bytes: int | None = None
    total_duration_ms: int | None = None
    ocr_duration_ms: int | None = None
    ocr_process_cpu_time_ms: int | None = None
    ocr_process_peak_rss_bytes: int | None = None
    ocr_process_peak_rss_delta_bytes: int | None = None
    llm_duration_ms: int | None = None
    extracted_text_chars: int | None = None
    analysis_chars: int | None = None
    llm_prompt_tokens: int | None = None
    llm_completion_tokens: int | None = None
    llm_model: str | None = None
    ocr_language: str | None = None
    rag_reference_count: int | None = None
    rag_reference_docs: int | None = None
    rag_indexed_chunks: int | None = None
    rag_duration_ms: int | None = None
    corrected_analysis: str | None = None
    corrected_pages: list[str] | None = None
    reviewed_by: str | None = None
    reviewer_name: str | None = None
    reviewed_at: datetime | None = None
    created_at: datetime

    class Config:
        from_attributes = True


PdfExtractionProgressStatus = Literal["idle", "running", "completed", "failed"]
PdfExtractionStage = Literal[
    "reading_pdf",
    "initializing_ocr",
    "ocr",
    "preparing_text",
    "retrieval",
    "llm",
    "indexing",
    "saving",
]


class PdfExtractionProgressEvent(BaseModel):
    """A progress snapshot pushed over the extraction-progress WebSocket."""

    type: Literal["progress"] = "progress"
    pdf_id: str
    status: PdfExtractionProgressStatus
    stage: PdfExtractionStage | None = None
    current_page: int | None = None
    total_pages: int | None = None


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


class PdfBatchUploadItem(BaseModel):
    filename: str
    pdf: PdfUploadResponse | None = None
    error: str | None = None


class PdfBatchUploadResponse(BaseModel):
    results: list[PdfBatchUploadItem]


class PdfUploadLimitResponse(BaseModel):
    max_files_per_upload: int


PdfDocumentStatus = Literal["not_extracted", "pending", "verified"]


class PdfStatusCounts(BaseModel):
    not_extracted: int
    pending: int
    verified: int


class PdfOverviewItem(BaseModel):
    id: str
    user_id: str
    uploader_name: str
    uploader_is_admin: bool
    original_name: str
    content_type: str
    size_bytes: int
    content_sha256: str | None
    created_at: datetime
    status: PdfDocumentStatus
    ocr_duration_ms: int | None = None
    ocr_process_cpu_time_ms: int | None = None
    ocr_process_peak_rss_bytes: int | None = None
    ocr_process_peak_rss_delta_bytes: int | None = None
    average_ocr_confidence: float | None = None


class PdfUploadsByUser(BaseModel):
    user_id: str
    display_name: str
    is_admin: bool
    upload_count: int


class PdfOverviewResponse(BaseModel):
    items: list[PdfOverviewItem]
    uploads_by_user: list[PdfUploadsByUser]
    status_counts: PdfStatusCounts
    total: int
    filtered_total: int
    total_size_bytes: int
    limit: int
    offset: int


class PdfReviewQueueItem(BaseModel):
    pdf_id: str
    extraction_id: str
    original_name: str
    uploader_name: str
    extracted_at: datetime
    reviewed_by: str | None
    reviewed_at: datetime | None


class PdfReviewOverviewResponse(BaseModel):
    pending_total: int
    reviewed_total: int
    reviewed_last_7_days: int
    pending: list[PdfReviewQueueItem]
    reviewed: list[PdfReviewQueueItem]
