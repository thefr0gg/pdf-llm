"""Mark deleted accounts instead of removing them.

Revision ID: 0012_keep_deleted_accounts
Revises: 0011_refresh_token_chain
Create Date: 2026-12-27
"""

from alembic import op
import sqlalchemy as sa


revision = "0012_keep_deleted_accounts"
down_revision = "0011_refresh_token_chain"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("deleted_by", sa.String(320), nullable=True))
    op.add_column("users", sa.Column("restored_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "restored_at")
    op.drop_column("users", "deleted_by")
    op.drop_column("users", "deleted_at")
