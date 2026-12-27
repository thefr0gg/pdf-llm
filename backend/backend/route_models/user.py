"""
Request/response schemas for the user CRUD routes.


file: backend/backend/route_models/user.py
"""

from typing import List, Optional

from pydantic import BaseModel, Field

from backend.route_models.auth import UserResponse


class UserUpdateRequest(BaseModel):
    matricule: Optional[str] = Field(default=None, min_length=1, max_length=320)
    first_name: Optional[str] = Field(default=None, max_length=100)
    family_name: Optional[str] = Field(default=None, max_length=100)
    is_active: Optional[bool] = None
    is_reviewer: Optional[bool] = None
    is_admin: Optional[bool] = None
    new_password: Optional[str] = Field(default=None, min_length=8, max_length=128)


class CreateUserRequest(BaseModel):
    matricule: str = Field(min_length=1, max_length=320)
    first_name: str = Field(default="", max_length=100)
    family_name: str = Field(default="", max_length=100)
    password: str = Field(min_length=8, max_length=128)
    is_active: bool = True
    is_admin: bool = False
    is_reviewer: bool = False
    # Required to bring back a deleted account together with its documents.
    restore_deleted: bool = False


class UserListResponse(BaseModel):
    items: List[UserResponse]
    total: int
    limit: int
    offset: int
