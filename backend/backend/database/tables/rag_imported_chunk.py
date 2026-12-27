import uuid

from datetime import datetime, timezone

from pgvector.sqlalchemy import Vector
from sqlalchemy import DateTime, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from backend.database.tables.base import Base
from backend.settings import settings


class RagImportedChunk(Base):
    """One embedded slice of a record imported from another deployment.

    The document itself stays where it came from, so there is no row in
    ``uploaded_pdfs`` or ``users`` to point at; the file's SHA-256 identifies it.
    """

    __tablename__ = "rag_imported_chunks"
    __table_args__ = (
        UniqueConstraint(
            "content_sha256", "chunk_index", name="uq_rag_imported_chunks_sha_chunk"
        ),
    )

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    content_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    original_name: Mapped[str] = mapped_column(String(255), nullable=False)
    chunk_index: Mapped[int] = mapped_column(Integer, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    embedding: Mapped[list[float]] = mapped_column(
        Vector(settings.rag_embedding_dimensions), nullable=False
    )
    embedding_model: Mapped[str] = mapped_column(String(255), nullable=False)
    imported_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
