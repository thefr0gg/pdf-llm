"""pgvector corpus for RAG extraction and RAG observability metrics.

Creates the pgvector extension, a ``pdf_text_chunks`` table holding one
embedding per OCR text chunk (with an HNSW cosine index), and records on
``pdf_extractions`` how much retrieval context each extraction used.

Revision ID: 0009_pdf_rag_vectors
Revises: 0008_ocr_resource_metrics
Create Date: 2026-12-26
"""

from alembic import op
import sqlalchemy as sa

from pgvector.sqlalchemy import Vector

from backend.settings import settings


revision = "0009_pdf_rag_vectors"
down_revision = "0008_ocr_resource_metrics"
branch_labels = None
depends_on = None


def upgrade() -> None:
    try:
        op.execute("CREATE EXTENSION IF NOT EXISTS vector")
    except Exception as exc:
        raise RuntimeError(
            "The pgvector extension is required for RAG extraction. Deploy "
            "PostgreSQL with the vector extension available, for example by "
            "using the pgvector/pgvector:pg16 image (set POSTGRES_IMAGE in "
            ".env to override)."
        ) from exc

    op.create_table(
        "pdf_text_chunks",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "pdf_id",
            sa.String(36),
            sa.ForeignKey("uploaded_pdfs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("user_id", sa.String(320), nullable=False),
        sa.Column("page_number", sa.Integer, nullable=False),
        sa.Column("chunk_index", sa.Integer, nullable=False),
        sa.Column("content", sa.Text, nullable=False),
        sa.Column(
            "embedding", Vector(settings.rag_embedding_dimensions), nullable=False
        ),
        sa.Column("ocr_avg_confidence", sa.Float, nullable=True),
        sa.Column("embedding_model", sa.String(255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "pdf_id", "chunk_index", name="uq_pdf_text_chunks_pdf_chunk"
        ),
    )
    op.create_index(
        "ix_pdf_text_chunks_pdf_id",
        "pdf_text_chunks",
        ["pdf_id"],
    )
    op.create_index(
        "ix_pdf_text_chunks_user_id",
        "pdf_text_chunks",
        ["user_id"],
    )
    op.create_index(
        "ix_pdf_text_chunks_embedding_hnsw",
        "pdf_text_chunks",
        [sa.text("embedding")],
        postgresql_using="hnsw",
        postgresql_ops={"embedding": "vector_cosine_ops"},
    )

    op.add_column(
        "pdf_extractions",
        sa.Column("rag_reference_count", sa.Integer(), nullable=True),
    )
    op.add_column(
        "pdf_extractions",
        sa.Column("rag_reference_docs", sa.Integer(), nullable=True),
    )
    op.add_column(
        "pdf_extractions",
        sa.Column("rag_indexed_chunks", sa.Integer(), nullable=True),
    )
    op.add_column(
        "pdf_extractions",
        sa.Column("rag_duration_ms", sa.Integer(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("pdf_extractions", "rag_duration_ms")
    op.drop_column("pdf_extractions", "rag_indexed_chunks")
    op.drop_column("pdf_extractions", "rag_reference_docs")
    op.drop_column("pdf_extractions", "rag_reference_count")
    op.drop_table("pdf_text_chunks")
    op.execute("DROP EXTENSION IF EXISTS vector")
