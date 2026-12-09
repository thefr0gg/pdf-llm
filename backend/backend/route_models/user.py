"""
Request/response schemas for the user CRUD routes.


file: backend/backend/route_models/user.py
"""

from typing import List, Optional

from pydantic import BaseModel, EmailStr

from backend.route_models.auth import UserResponse


class UserUpdateRequest(BaseModel):
    email: Optional[EmailStr] = None
    is_active: Optional[bool] = None


class UserListResponse(BaseModel):
    items: List[UserResponse]
    total: int
    limit: int
    offset: int
