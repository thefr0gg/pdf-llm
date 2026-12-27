"""Hold RAG records imported from another deployment.

They have no document or user here, so they live beside ``pdf_text_chunks``
instead of in it, and removing them leaves the deployment as it was.

Revision ID: 0015_rag_imported_records
Revises: 0014_corrected_ocr_text
Create Date: 2026-12-27
"""

from alembic import op
import sqlalchemy as sa

from pgvector.sqlalchemy import Vector

from backend.settings import settings


revision = "0015_rag_imported_records"
down_revision = "0014_corrected_ocr_text"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "rag_imported_chunks",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("content_sha256", sa.String(64), nullable=False),
        sa.Column("original_name", sa.String(255), nullable=False),
        sa.Column("chunk_index", sa.Integer, nullable=False),
        sa.Column("content", sa.Text, nullable=False),
        sa.Column(
            "embedding", Vector(settings.rag_embedding_dimensions), nullable=False
        ),
        sa.Column("embedding_model", sa.String(255), nullable=False),
        sa.Column("imported_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "content_sha256", "chunk_index", name="uq_rag_imported_chunks_sha_chunk"
        ),
    )
    op.create_index(
        "ix_rag_imported_chunks_embedding_hnsw",
        "rag_imported_chunks",
        [sa.text("embedding")],
        postgresql_using="hnsw",
        postgresql_ops={"embedding": "vector_cosine_ops"},
    )


def downgrade() -> None:
    op.drop_table("rag_imported_chunks")
