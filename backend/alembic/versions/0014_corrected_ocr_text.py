"""Let a reviewer's cleaned OCR text be kept beside the original.

Revision ID: 0014_corrected_ocr_text
Revises: 0013_rag_organised_records
Create Date: 2026-12-27
"""

from alembic import op
import sqlalchemy as sa


revision = "0014_corrected_ocr_text"
down_revision = "0013_rag_organised_records"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("pdf_extractions", sa.Column("corrected_pages", sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column("pdf_extractions", "corrected_pages")
