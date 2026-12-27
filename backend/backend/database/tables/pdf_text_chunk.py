import uuid

from datetime import datetime, timezone

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from backend.database.tables.base import Base
from backend.settings import settings


class PdfTextChunk(Base):
    """One embedded slice of a PDF's organised data, stored for RAG retrieval.

    Chunks are replaced when a PDF is re-extracted or its result verified, so
    the corpus always reflects the latest data of every processed document. ``user_id`` is
    denormalized from ``uploaded_pdfs`` so retrieval can be scoped (or not)
    without a join, and so the provenance of every passage stays visible.
    """

    __tablename__ = "pdf_text_chunks"
    __table_args__ = (
        UniqueConstraint("pdf_id", "chunk_index", name="uq_pdf_text_chunks_pdf_chunk"),
        Index("ix_pdf_text_chunks_pdf_id", "pdf_id"),
        Index("ix_pdf_text_chunks_user_id", "user_id"),
    )

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    pdf_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("uploaded_pdfs.id", ondelete="CASCADE"),
        nullable=False,
    )
    user_id: Mapped[str] = mapped_column(String(320), nullable=False)
    page_number: Mapped[int] = mapped_column(Integer, nullable=False)
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    embedding: Mapped[list[float]] = mapped_column(
        Vector(settings.rag_embedding_dimensions), nullable=False
    )
    ocr_avg_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    embedding_model: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
