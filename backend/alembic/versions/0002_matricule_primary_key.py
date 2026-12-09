"""Promote matricule to the users primary key.

Revision ID: 0002_matricule_primary_key
Revises: 0001_initial_schema
Create Date: 2026-12-09
"""

from alembic import op
import sqlalchemy as sa


revision = "0002_matricule_primary_key"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "users" not in inspector.get_table_names():
        return

    columns = {column["name"] for column in inspector.get_columns("users")}
    if "matricule" in columns:
        return
    if "email" not in columns or "id" not in columns:
        return

    if bind.dialect.name != "postgresql":
        raise RuntimeError(
            "Legacy email-based databases require a PostgreSQL migration to matricule; "
            "use a fresh database or add the platform-specific migration manually."
        )

    op.execute("ALTER TABLE users ADD COLUMN matricule VARCHAR(320)")
    op.execute("UPDATE users SET matricule = email")
    op.execute("ALTER TABLE users ALTER COLUMN matricule SET NOT NULL")

    for table_name in ("refresh_tokens", "auth_logs", "uploaded_pdfs"):
        if table_name not in inspector.get_table_names():
            continue
        op.execute(f"ALTER TABLE {table_name} ADD COLUMN user_matricule VARCHAR(320)")
        op.execute(
            f"UPDATE {table_name} AS child "
            f"SET user_matricule = users.matricule "
            f"FROM users WHERE child.user_id = users.id"
        )

        foreign_keys = inspector.get_foreign_keys(table_name)
        for foreign_key in foreign_keys:
            if foreign_key.get("constrained_columns") == ["user_id"]:
                constraint_name = foreign_key.get("name")
                if constraint_name:
                    op.execute(
                        f"ALTER TABLE {table_name} DROP CONSTRAINT {constraint_name}"
                    )

        op.execute(f"ALTER TABLE {table_name} DROP COLUMN user_id")
        op.execute(
            f"ALTER TABLE {table_name} RENAME COLUMN user_matricule TO user_id"
        )
        op.execute(
            f"ALTER TABLE {table_name} ALTER COLUMN user_id SET NOT NULL"
        )

    op.execute("DROP INDEX IF EXISTS ix_users_email")
    primary_key = inspector.get_pk_constraint("users")
    primary_key_name = primary_key.get("name")
    if primary_key_name:
        op.execute(f"ALTER TABLE users DROP CONSTRAINT {primary_key_name}")

    op.execute("ALTER TABLE users DROP COLUMN id")
    op.execute("ALTER TABLE users DROP COLUMN email")
    op.execute("ALTER TABLE users ADD PRIMARY KEY (matricule)")
    op.execute(
        "CREATE UNIQUE INDEX ix_users_matricule ON users (matricule)"
    )

    for table_name in ("refresh_tokens", "auth_logs", "uploaded_pdfs"):
        if table_name not in inspector.get_table_names():
            continue
        op.execute(
            f"ALTER TABLE {table_name} ADD CONSTRAINT fk_{table_name}_matricule "
            f"FOREIGN KEY (user_id) REFERENCES users(matricule)"
        )


def downgrade() -> None:
    pass
