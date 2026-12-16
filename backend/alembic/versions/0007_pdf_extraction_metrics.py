"""Store PDF extraction operation metrics.

Revision ID: 0007_pdf_extraction_metrics
Revises: 0006_pdf_ocr_json
Create Date: 2026-12-16
"""

from alembic import op
import sqlalchemy as sa


revision = "0007_pdf_extraction_metrics"
down_revision = "0006_pdf_ocr_json"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "pdf_extractions",
        sa.Column("pdf_size_bytes", sa.Integer(), nullable=True),
    )
    op.add_column(
        "pdf_extractions",
        sa.Column("total_duration_ms", sa.Integer(), nullable=True),
    )
    op.add_column(
        "pdf_extractions",
        sa.Column("ocr_duration_ms", sa.Integer(), nullable=True),
    )
    op.add_column(
        "pdf_extractions",
        sa.Column("llm_duration_ms", sa.Integer(), nullable=True),
    )
    op.add_column(
        "pdf_extractions",
        sa.Column("extracted_text_chars", sa.Integer(), nullable=True),
    )
    op.add_column(
        "pdf_extractions",
        sa.Column("analysis_chars", sa.Integer(), nullable=True),
    )
    op.add_column(
        "pdf_extractions",
        sa.Column("llm_prompt_tokens", sa.Integer(), nullable=True),
    )
    op.add_column(
        "pdf_extractions",
        sa.Column("llm_completion_tokens", sa.Integer(), nullable=True),
    )
    op.add_column(
        "pdf_extractions",
        sa.Column("llm_model", sa.String(length=255), nullable=True),
    )
    op.add_column(
        "pdf_extractions",
        sa.Column("ocr_language", sa.String(length=32), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("pdf_extractions", "ocr_language")
    op.drop_column("pdf_extractions", "llm_model")
    op.drop_column("pdf_extractions", "llm_completion_tokens")
    op.drop_column("pdf_extractions", "llm_prompt_tokens")
    op.drop_column("pdf_extractions", "analysis_chars")
    op.drop_column("pdf_extractions", "extracted_text_chars")
    op.drop_column("pdf_extractions", "llm_duration_ms")
    op.drop_column("pdf_extractions", "ocr_duration_ms")
    op.drop_column("pdf_extractions", "total_duration_ms")
    op.drop_column("pdf_extractions", "pdf_size_bytes")
