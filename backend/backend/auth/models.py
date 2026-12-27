"""
This file contains models used in the Auth class.


file: backend/backend/auth/models.py
"""

from datetime import (
    datetime,
)

from pydantic import BaseModel


class TokenPayload(BaseModel):
    sub: str
    exp: datetime
    # Absent on tokens issued before it was added.
    iat: datetime | None = None
    scopes: list[str] = []
    jti: str


class RefreshTokenData(BaseModel):
    user_id: str
    token_id: str
    device_id: str
    expires_at: datetime
    revoked: bool = False
