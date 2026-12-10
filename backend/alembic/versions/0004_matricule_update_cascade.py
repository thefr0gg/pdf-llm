"""Cascade matricule changes to dependent records.

Revision ID: 0004_matricule_update_cascade
Revises: 0003_user_names
Create Date: 2026-12-10
"""

from alembic import op
import sqlalchemy as sa


revision = "0004_matricule_update_cascade"
down_revision = "0003_user_names"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    inspector = sa.inspect(bind)
    for table_name in ("refresh_tokens", "auth_logs", "uploaded_pdfs"):
        for foreign_key in inspector.get_foreign_keys(table_name):
            if foreign_key.get("referred_table") == "users" and "user_id" in foreign_key.get("constrained_columns", []):
                constraint_name = foreign_key.get("name")
                if constraint_name:
                    op.execute(f'ALTER TABLE "{table_name}" DROP CONSTRAINT "{constraint_name}"')

        on_delete = " ON DELETE CASCADE" if table_name == "uploaded_pdfs" else ""
        constraint_name = f"fk_{table_name}_matricule"
        op.execute(
            f'ALTER TABLE "{table_name}" ADD CONSTRAINT "{constraint_name}" '
            f'FOREIGN KEY (user_id) REFERENCES users(matricule) '
            f"ON UPDATE CASCADE{on_delete}"
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    for table_name in ("refresh_tokens", "auth_logs", "uploaded_pdfs"):
        constraint_name = f"fk_{table_name}_matricule"
        op.execute(f'ALTER TABLE "{table_name}" DROP CONSTRAINT IF EXISTS "{constraint_name}"')
        on_delete = " ON DELETE CASCADE" if table_name == "uploaded_pdfs" else ""
        op.execute(
            f'ALTER TABLE "{table_name}" ADD CONSTRAINT "{constraint_name}" '
            f"FOREIGN KEY (user_id) REFERENCES users(matricule){on_delete}"
        )
