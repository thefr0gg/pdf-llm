import uuid

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import (
    BigInteger,
    JSON,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from backend.database.tables.base import Base


class PdfExtraction(Base):
    __tablename__ = "pdf_extractions"
    __table_args__ = (
        Index("ix_pdf_extractions_pdf_created_at", "pdf_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    pdf_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("uploaded_pdfs.id", ondelete="CASCADE"), nullable=False
    )
    page_count: Mapped[int] = mapped_column(Integer, nullable=False)
    extracted_text: Mapped[str] = mapped_column(Text, nullable=False)
    analysis: Mapped[str] = mapped_column(Text, nullable=False)
    ocr_data: Mapped[list[dict[str, Any]] | None] = mapped_column(JSON, nullable=True)
    pdf_size_bytes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    total_duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    ocr_duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    ocr_process_cpu_time_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    ocr_process_peak_rss_bytes: Mapped[int | None] = mapped_column(
        BigInteger, nullable=True
    )
    ocr_process_peak_rss_delta_bytes: Mapped[int | None] = mapped_column(
        BigInteger, nullable=True
    )
    llm_duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    extracted_text_chars: Mapped[int | None] = mapped_column(Integer, nullable=True)
    analysis_chars: Mapped[int | None] = mapped_column(Integer, nullable=True)
    llm_prompt_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    llm_completion_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    llm_model: Mapped[str | None] = mapped_column(String(255), nullable=True)
    ocr_language: Mapped[str | None] = mapped_column(String(32), nullable=True)
    rag_reference_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    rag_reference_docs: Mapped[int | None] = mapped_column(Integer, nullable=True)
    rag_indexed_chunks: Mapped[int | None] = mapped_column(Integer, nullable=True)
    rag_duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # A reviewer's corrected copy of ``analysis``; the original is kept.
    corrected_analysis: Mapped[str | None] = mapped_column(Text, nullable=True)
    # The OCR text as the reviewer cleaned it, one string per page.
    corrected_pages: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    reviewed_by: Mapped[str | None] = mapped_column(String(320), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
