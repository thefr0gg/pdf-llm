import uuid

from datetime import datetime, timezone

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text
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
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False
    )
