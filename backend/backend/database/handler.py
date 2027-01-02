"""
This file contains a database class for handling database interactions.


file:backend/backend/database/handler.py
"""

from pathlib import Path

import sqlalchemy
from alembic import command
from alembic.config import Config
from sqlalchemy import inspect
from sqlalchemy.orm import sessionmaker

# Database connection
# Logger
from backend.logger import logger


class DatabaseStartupError(RuntimeError):
    """Raised when the application cannot reach or initialize PostgreSQL."""


class DatabaseHandler:
    def __init__(self, database_engine: sqlalchemy.create_engine) -> None:
        self.database_engine = database_engine
        self.database_session = sessionmaker(
            bind=self.database_engine, expire_on_commit=False
        )

        self.run_migrations()

    def run_migrations(self) -> None:
        """Apply pending Alembic migrations before the app accepts requests."""
        try:
            logger.info("Checking database connection")
            with self.database_engine.connect() as conn:
                conn.exec_driver_sql("SELECT 1")
            logger.info("Database connection successful")
        except Exception as exc:
            message = f"Database connection failed: {exc}"
            logger.error(message)
            raise DatabaseStartupError(message) from exc

        config_path = Path(__file__).resolve().parents[2] / "alembic.ini"
        config = Config(str(config_path))
        config.set_main_option(
            "sqlalchemy.url",
            # Alembic's config parser treats "%" as interpolation, and the
            # URL holds percent-encoded credentials.
            self.database_engine.url.render_as_string(hide_password=False).replace(
                "%", "%%"
            ),
        )

        try:
            logger.info("Starting database migration check")
            with self.database_engine.begin() as connection:
                config.attributes["connection"] = connection
                inspector = inspect(connection)
                existing_legacy_schema = not inspector.has_table(
                    "alembic_version"
                ) and inspector.has_table("users")
                if existing_legacy_schema:
                    logger.info("Stamping legacy schema as 0001_initial_schema")
                    command.stamp(config, "0001_initial_schema")
                logger.info("Applying migrations to head")
                command.upgrade(config, "head")
            logger.info("Database migrations are up to date")
        except Exception as exc:
            message = f"Database migration failed: {exc}"
            logger.error(message)
            raise DatabaseStartupError(message) from exc
