"""
FastAPI dependency for obtaining a database session.


file: backend/backend/database/deps.py
"""

from collections.abc import Generator

from fastapi import Request
from sqlalchemy.orm import Session


def get_db(request: Request) -> Generator[Session, None, None]:
    session_factory = request.app.state.db_sessionmaker
    session = session_factory()
    try:
        yield session
    finally:
        session.close()
