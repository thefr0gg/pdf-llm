"""
Request/response schemas for the auth routes.


file: backend/backend/route_models/auth.py
"""

from datetime import datetime

from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    matricule: str = Field(min_length=1, max_length=320)
    password: str = Field(min_length=8, max_length=128)
    first_name: str = Field(default="", max_length=100)
    family_name: str = Field(default="", max_length=100)


class LoginRequest(BaseModel):
    matricule: str = Field(min_length=1, max_length=320)
    password: str


class UserResponse(BaseModel):
    matricule: str
    first_name: str
    family_name: str
    is_active: bool
    scopes: str
    created_at: datetime

    class Config:
        from_attributes = True



class MessageResponse(BaseModel):
    message: str


class ChangePasswordRequest(BaseModel):
    old_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class SessionResponse(BaseModel):
    token_id: str
    device_id: str
    created_at: datetime
    expires_at: datetime
    is_current: bool = False


class SessionListResponse(BaseModel):
    items: list[SessionResponse]
