"""
User table.


file: backend/backend/database/tables/user.py
"""

from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    DateTime,
    String,
)
from sqlalchemy.orm import Mapped, mapped_column

from backend.database.tables.base import Base


class User(Base):
    __tablename__ = "users"

    matricule: Mapped[str] = mapped_column(
        String(320), primary_key=True, nullable=False
    )
    first_name: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    family_name: Mapped[str] = mapped_column(String(100), default="", nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    scopes: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    # Accounts are never removed: history and documents stay attributable.
    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    deleted_by: Mapped[str | None] = mapped_column(String(320), nullable=True)
    restored_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )
