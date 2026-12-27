"""Empty the RAG corpus: it held OCR text and now holds organised records.

The chunks are derived from stored extractions. Rebuild them with
``python -m backend.rag.reindex``.

Revision ID: 0013_rag_organised_records
Revises: 0012_keep_deleted_accounts
Create Date: 2026-12-27
"""

from alembic import op


revision = "0013_rag_organised_records"
down_revision = "0012_keep_deleted_accounts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("DELETE FROM pdf_text_chunks")


def downgrade() -> None:
    # Nothing to restore: the old chunks are rebuilt from the extractions.
    pass
