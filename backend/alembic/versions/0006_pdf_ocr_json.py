"""Persist raw PaddleOCR predictions.

Revision ID: 0006_pdf_ocr_json
Revises: 0005_pdf_hash_extractions
Create Date: 2026-12-15
"""

from alembic import op
import sqlalchemy as sa


revision = "0006_pdf_ocr_json"
down_revision = "0005_pdf_hash_extractions"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "pdf_extractions",
        sa.Column("ocr_data", sa.JSON(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("pdf_extractions", "ocr_data")
