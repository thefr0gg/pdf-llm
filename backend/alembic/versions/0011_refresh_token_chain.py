"""Record which refresh token replaced which, to detect replays.

Revision ID: 0011_refresh_token_chain
Revises: 0010_extraction_review
Create Date: 2026-12-27
"""

from alembic import op
import sqlalchemy as sa


revision = "0011_refresh_token_chain"
down_revision = "0010_extraction_review"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("refresh_tokens", sa.Column("replaced_by", sa.String(36), nullable=True))
    op.add_column("refresh_tokens", sa.Column("rotated_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("refresh_tokens", "rotated_at")
    op.drop_column("refresh_tokens", "replaced_by")
