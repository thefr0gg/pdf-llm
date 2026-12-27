"""
FastAPI dependencies for authentication and permissions.


file: backend/backend/auth/dependency.py
"""

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from backend.auth.auth import Auth
from backend.database.deps import get_db
from backend.database.tables import User


def get_auth(db: Session = Depends(get_db)) -> Auth:
    return Auth(db=db)


def has_scope(user, *wanted: str) -> bool:
    """Whether the account holds any of these scopes (``scopes`` is a CSV)."""
    return bool(set(wanted) & set(user.scopes.split(",")))


def can_review(user) -> bool:
    """Reviewers and admins may read and verify anyone's extractions."""
    return has_scope(user, "admin", "reviewer")


def require_user(request: Request, auth: Auth = Depends(get_auth)) -> User:
    return auth.get_current_user(request)


def require_admin(user: User = Depends(require_user)) -> User:
    if not has_scope(user, "admin"):
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    return user


def require_reviewer(user: User = Depends(require_user)) -> User:
    if not can_review(user):
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    return user


def require_uploader(user: User = Depends(require_user)) -> User:
    """Reviewers check other people's documents; they do not add their own."""
    if has_scope(user, "reviewer") and not has_scope(user, "admin"):
        raise HTTPException(status_code=403, detail="Reviewers cannot upload documents")
    return user
