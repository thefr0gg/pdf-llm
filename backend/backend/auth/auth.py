"""
This file handles authentification.


file: backend/backend/auth/auth.py
"""

import uuid

from typing import Optional, List
from datetime import datetime, timedelta, timezone
from pydantic import BaseModel, Field
from jose import jwt, JWTError
from passlib.context import CryptContext
from sqlalchemy.orm import Session
from fastapi import (
    HTTPException,
    status,
    Request,
    WebSocket,
)

# Models
from backend.auth.models import TokenPayload, RefreshTokenData

# Settings
from backend.settings import settings

# Database tables
from backend.database.tables import User, RefreshToken, AuthLog

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# Requests sent together can present the same token; within this window the
# later ones are refused without treating the session as stolen.
REUSE_GRACE = timedelta(seconds=10)


class Auth(BaseModel):
    class Config:
        arbitrary_types_allowed = True

    db: Session

    # ----------------
    # Passwords
    # ----------------
    def hash_password(self, password: str) -> str:
        return pwd_context.hash(password)

    def verify_password(self, plain: str, hashed: str) -> bool:
        return pwd_context.verify(plain, hashed)

    # ----------------
    # Token creation
    # ----------------
    def create_access_token(
        self,
        user_id: str,
        scopes: List[str],
        expires: Optional[timedelta] = None,
    ) -> str:

        expire = datetime.now(timezone.utc) + (
            expires or timedelta(minutes=settings.access_token_expire_minutes)
        )

        payload = {
            "sub": user_id,
            "scopes": scopes,
            "iat": datetime.now(timezone.utc),
            "exp": expire,
            "jti": str(uuid.uuid4()),
        }

        return jwt.encode(payload, settings.secret_key, algorithm=settings.algorithm)

    def create_refresh_token(self, user_id: str, device_id: str) -> str:
        token_id = str(uuid.uuid4())
        expire = datetime.now(timezone.utc) + timedelta(
            days=settings.refresh_token_expire_days
        )

        payload = {
            "sub": user_id,
            "jti": token_id,
            "exp": expire,
            "type": "refresh",
        }

        token = jwt.encode(payload, settings.secret_key, algorithm=settings.algorithm)

        self._insert_refresh_token(user_id, token_id, device_id, expire)
        return token

    # ----------------
    # Token verification
    # ----------------
    def verify_access_token(self, token: str) -> TokenPayload:
        try:
            payload = jwt.decode(
                token, settings.secret_key, algorithms=[settings.algorithm]
            )
            # Both kinds share a key; a refresh token lives far longer and is
            # only revocable where refresh tokens are expected.
            if payload.get("type") == "refresh":
                raise JWTError("Not an access token")
            return TokenPayload(**payload)
        except JWTError:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid access token",
            )

    def verify_refresh_token(self, token: str) -> RefreshTokenData:
        try:
            payload = jwt.decode(
                token, settings.secret_key, algorithms=[settings.algorithm]
            )
        except JWTError:
            raise HTTPException(status_code=401, detail="Invalid refresh token")

        token_id = payload["jti"]
        user_id = payload["sub"]

        record = self._get_refresh_token(token_id)

        if not record or record.revoked:
            raise HTTPException(status_code=401, detail="Refresh token revoked")

        return RefreshTokenData(
            user_id=record.user_id,
            token_id=record.token_id,
            device_id=record.device_id,
            expires_at=record.expires_at,
            revoked=record.revoked,
        )

    # ----------------
    # Refresh token lifecycle
    # ----------------
    def _insert_refresh_token(
        self,
        user_id: str,
        token_id: str,
        device_id: str,
        expires_at: datetime,
    ) -> None:
        self.db.add(
            RefreshToken(
                token_id=token_id,
                user_id=user_id,
                device_id=device_id,
                expires_at=expires_at,
            )
        )
        self.db.commit()

    def rotate_refresh_token(self, old_token: str) -> str:
        self._reject_replayed_token(old_token)
        old = self.verify_refresh_token(old_token)
        new_token = self.create_refresh_token(old.user_id, old.device_id)

        record = self._get_refresh_token(old.token_id)
        record.revoked = True
        record.replaced_by = jwt.get_unverified_claims(new_token)["jti"]
        record.rotated_at = datetime.now(timezone.utc)
        self.db.commit()
        return new_token

    def _reject_replayed_token(self, token: str) -> None:
        """End the session if an already rotated token is presented again.

        Either the client or someone who copied the token holds a newer one, so
        every token descended from the replayed one is revoked. Other sessions
        of the user are not affected.
        """
        try:
            payload = jwt.decode(
                token, settings.secret_key, algorithms=[settings.algorithm]
            )
        except JWTError:
            return  # verify_refresh_token reports it
        record = self._get_refresh_token(payload.get("jti"))
        if not record or not record.replaced_by:
            return

        rotated_at = record.rotated_at
        if rotated_at.tzinfo is None:  # SQLite drops the time zone
            rotated_at = rotated_at.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) - rotated_at <= REUSE_GRACE:
            return

        while record.replaced_by:
            record = self._get_refresh_token(record.replaced_by)
            if not record:
                break
            record.revoked = True
        self.db.commit()
        raise HTTPException(status_code=401, detail="Token reuse detected")

    def revoke_refresh_token(self, token_id: str) -> None:
        record = self._get_refresh_token(token_id)
        if record:
            record.revoked = True
            self.db.commit()

    def revoke_all_user_tokens(self, user_id: str) -> None:
        self.db.query(RefreshToken).filter(RefreshToken.user_id == user_id).update(
            {"revoked": True}
        )
        self.db.commit()

    def _get_refresh_token(self, token_id: str) -> Optional[RefreshToken]:
        return (
            self.db.query(RefreshToken)
            .filter(RefreshToken.token_id == token_id)
            .first()
        )

    # ----------------
    # FastAPI helpers
    # ----------------
    def get_current_user(self, request: Request | WebSocket) -> User:
        """Resolve the authenticated user from the HTTP or WebSocket cookie."""

        token = request.cookies.get("access_token")
        if not token:
            raise HTTPException(status_code=401, detail="Missing access token")

        payload = self.verify_access_token(token)
        user = self._get_user(payload.sub)

        if not user or user.deleted_at:
            raise HTTPException(status_code=401, detail="User not found")

        # A matricule can be reused, and a deleted account restored; tokens from
        # before either must not carry over.
        if payload.iat is not None:
            valid_from = user.restored_at or user.created_at
            if valid_from.tzinfo is None:  # SQLite drops the time zone
                valid_from = valid_from.replace(tzinfo=timezone.utc)
            if payload.iat.timestamp() < int(valid_from.timestamp()):
                raise HTTPException(status_code=401, detail="Invalid access token")

        if not user.is_active:
            raise HTTPException(status_code=403, detail="Account inactive")

        return user

    def require_user(self):
        def dependency(request: Request):
            return self.get_current_user(request)

        return dependency

    def require_active_user(self):
        def dependency(request: Request):
            user = self.get_current_user(request)

            if not user.is_active:
                raise HTTPException(status_code=403, detail="Inactive user")
            return user

        return dependency

    def require_scope(self, scope: str):
        def dependency(request: Request):
            token = request.cookies.get("access_token")
            payload = self.verify_access_token(token)
            if scope not in payload.scopes:
                raise HTTPException(status_code=403, detail="Insufficient scope")

        return dependency

    # ----------------
    # Authentication
    # ----------------
    def authenticate_user(self, matricule: str, password: str) -> Optional[User]:
        user = self._get_user_by_matricule(matricule)
        if not user or user.deleted_at:
            return None

        if not self.verify_password(password, user.password_hash):
            return None

        return user

    def change_password(
        self, user_id: str, old_password: str, new_password: str
    ) -> None:
        user = self._get_user(user_id)
        if not user or not self.verify_password(old_password, user.password_hash):
            raise HTTPException(status_code=403, detail="Invalid password")

        user.password_hash = self.hash_password(new_password)
        self._save_user(user)

        self.invalidate_sessions_on_password_change(user_id)

    def invalidate_sessions_on_password_change(self, user_id: str) -> None:
        self.revoke_all_user_tokens(user_id)

    # ----------------
    # User persistence
    # ----------------
    def _get_user(self, matricule: str) -> Optional[User]:
        return self.db.query(User).filter(User.matricule == matricule).first()

    def _get_user_by_matricule(self, matricule: str) -> Optional[User]:
        return self.db.query(User).filter(User.matricule == matricule).first()

    def _save_user(self, user: User) -> None:
        self.db.add(user)
        self.db.commit()
        self.db.refresh(user)

    # ----------------
    # Security intelligence
    # ----------------
    def log_auth_event(
        self,
        user_id: str,
        event_type: str,
        ip: str,
        user_agent: str,
    ) -> None:
        self._insert_auth_log(
            user_id=user_id,
            event_type=event_type,
            ip=ip,
            user_agent=user_agent,
        )

    def _insert_auth_log(
        self,
        user_id: str,
        event_type: str,
        ip: str,
        user_agent: str,
    ) -> None:
        self.db.add(
            AuthLog(
                user_id=user_id,
                event_type=event_type,
                ip=ip,
                user_agent=user_agent,
            )
        )
        self.db.commit()
