"""
Request/response schemas for the user CRUD routes.


file: backend/backend/route_models/user.py
"""

from pydantic import BaseModel, Field

from backend.route_models.auth import UserResponse


class UserUpdateRequest(BaseModel):
    matricule: str | None = Field(default=None, min_length=1, max_length=320)
    first_name: str | None = Field(default=None, max_length=100)
    family_name: str | None = Field(default=None, max_length=100)
    is_active: bool | None = None
    is_reviewer: bool | None = None
    is_admin: bool | None = None
    new_password: str | None = Field(default=None, min_length=8, max_length=128)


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
    items: list[UserResponse]
    total: int
    limit: int
    offset: int
