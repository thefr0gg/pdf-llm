"""Store backend process resource usage for PDF OCR.

Revision ID: 0008_ocr_resource_metrics
Revises: 0007_pdf_extraction_metrics
Create Date: 2026-12-16
"""

from alembic import op
import sqlalchemy as sa


revision = "0008_ocr_resource_metrics"
down_revision = "0007_pdf_extraction_metrics"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "pdf_extractions",
        sa.Column("ocr_process_cpu_time_ms", sa.Integer(), nullable=True),
    )
    op.add_column(
        "pdf_extractions",
        sa.Column("ocr_process_peak_rss_bytes", sa.BigInteger(), nullable=True),
    )
    op.add_column(
        "pdf_extractions",
        sa.Column("ocr_process_peak_rss_delta_bytes", sa.BigInteger(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("pdf_extractions", "ocr_process_peak_rss_delta_bytes")
    op.drop_column("pdf_extractions", "ocr_process_peak_rss_bytes")
    op.drop_column("pdf_extractions", "ocr_process_cpu_time_ms")
