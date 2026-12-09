"""
Request/response schemas for the auth routes.


file: backend/backend/route_models/auth.py
"""

from datetime import datetime

from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    matricule: str = Field(min_length=1, max_length=320)
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    matricule: str = Field(min_length=1, max_length=320)
    password: str


class UserResponse(BaseModel):
    matricule: str
    is_active: bool
    scopes: str
    created_at: datetime

    class Config:
        from_attributes = True



class MessageResponse(BaseModel):
    message: str
