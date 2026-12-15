"""Add per-user PDF hashes and extraction history.

Revision ID: 0005_pdf_hash_extractions
Revises: 0004_matricule_update_cascade
Create Date: 2026-12-15
"""

from alembic import op
import sqlalchemy as sa


revision = "0005_pdf_hash_extractions"
down_revision = "0004_matricule_update_cascade"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "uploaded_pdfs",
        sa.Column("content_sha256", sa.String(length=64), nullable=True),
    )
    op.create_unique_constraint(
        "uq_uploaded_pdfs_user_content_sha256",
        "uploaded_pdfs",
        ["user_id", "content_sha256"],
    )
    op.create_table(
        "pdf_extractions",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("pdf_id", sa.String(length=36), nullable=False),
        sa.Column("page_count", sa.Integer(), nullable=False),
        sa.Column("extracted_text", sa.Text(), nullable=False),
        sa.Column("analysis", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["pdf_id"], ["uploaded_pdfs.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_pdf_extractions_pdf_created_at",
        "pdf_extractions",
        ["pdf_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_pdf_extractions_pdf_created_at", table_name="pdf_extractions")
    op.drop_table("pdf_extractions")
    op.drop_constraint(
        "uq_uploaded_pdfs_user_content_sha256",
        "uploaded_pdfs",
        type_="unique",
    )
    op.drop_column("uploaded_pdfs", "content_sha256")
