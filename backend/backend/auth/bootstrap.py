"""
Creation of the first administrator.


file: backend/backend/auth/bootstrap.py
"""

from datetime import datetime, timezone

from sqlalchemy.orm import Session

from backend.auth.auth import Auth
from backend.database.tables import User
from backend.logger import logger


def ensure_administrator(session: Session, matricule: str, password: str) -> None:
    """Create the bootstrap account, only if nobody can administer the system.

    While an active administrator exists, the configured account is left alone,
    so removing its role or disabling it survives a restart. With none, it is
    the way back in.
    """
    active = session.query(User).filter(
        User.deleted_at.is_(None), User.is_active.is_(True)
    )
    if any("admin" in user.scopes.split(",") for user in active):
        return

    auth = Auth(db=session)
    user = session.query(User).filter(User.matricule == matricule).first()
    if user is None:
        session.add(
            User(
                matricule=matricule,
                password_hash=auth.hash_password(password),
                is_active=True,
                scopes="admin",
            )
        )
        session.commit()
        logger.info("Created bootstrap administrator: matricule=%s", matricule)
        return

    # Whoever held a deleted or disabled account must not get it back as an
    # administrator: the operator's configured password replaces the old one.
    # An account that was only demoted keeps its own.
    if user.deleted_at or not user.is_active:
        user.password_hash = auth.hash_password(password)
    # Sessions from before the recovery must not inherit the role. ``restored_at``
    # rejects the access tokens, revocation the refresh tokens.
    user.restored_at = datetime.now(timezone.utc)
    auth.revoke_all_user_tokens(matricule)
    user.scopes = ",".join(
        sorted(set(filter(None, user.scopes.split(","))) | {"admin"})
    )
    user.is_active = True
    user.deleted_at = None
    user.deleted_by = None
    session.commit()
    auth.log_auth_event(
        user_id=matricule, event_type="admin_recovered", ip="startup", user_agent=""
    )
    logger.warning(
        "No active administrator was left; restored the role to matricule=%s", matricule
    )
