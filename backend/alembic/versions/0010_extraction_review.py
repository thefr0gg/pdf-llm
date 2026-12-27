"""Store reviewer corrections on extractions.

Revision ID: 0010_extraction_review
Revises: 0009_pdf_rag_vectors
Create Date: 2026-12-27
"""

from alembic import op
import sqlalchemy as sa


revision = "0010_extraction_review"
down_revision = "0009_pdf_rag_vectors"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("pdf_extractions", sa.Column("corrected_analysis", sa.Text(), nullable=True))
    op.add_column("pdf_extractions", sa.Column("reviewed_by", sa.String(320), nullable=True))
    op.add_column("pdf_extractions", sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("pdf_extractions", "reviewed_at")
    op.drop_column("pdf_extractions", "reviewed_by")
    op.drop_column("pdf_extractions", "corrected_analysis")
