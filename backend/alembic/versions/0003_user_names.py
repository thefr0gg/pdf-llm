"""Add user display names.

Revision ID: 0003_user_names
Revises: 0002_matricule_primary_key
Create Date: 2026-12-10
"""

from alembic import op
import sqlalchemy as sa


revision = "0003_user_names"
down_revision = "0002_matricule_primary_key"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "users" not in inspector.get_table_names():
        return

    columns = {column["name"] for column in inspector.get_columns("users")}
    if "first_name" not in columns:
        op.add_column("users", sa.Column("first_name", sa.String(length=100), nullable=False, server_default=""))
    if "family_name" not in columns:
        op.add_column("users", sa.Column("family_name", sa.String(length=100), nullable=False, server_default=""))


def downgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_column("family_name")
        batch_op.drop_column("first_name")
