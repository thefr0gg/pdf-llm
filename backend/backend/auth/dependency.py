"""
FastAPI dependency for constructing an Auth instance bound to the
current request's database session.


file: backend/backend/auth/dependency.py
"""

from fastapi import Depends
from sqlalchemy.orm import Session

from backend.database.deps import get_db
from backend.auth.auth import Auth


def get_auth(db: Session = Depends(get_db)) -> Auth:
    return Auth(db=db)
