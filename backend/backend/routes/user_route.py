"""
User CRUD routes.


file: backend/backend/routes/user_route.py
"""

from fastapi import APIRouter, Depends, HTTPException, Request, status

from backend.auth.auth import Auth
from backend.auth.dependency import get_auth
from backend.database.tables import User
from backend.route_models import (
    UserResponse,
    UserUpdateRequest,
    UserListResponse,
)

user_router = APIRouter(prefix="/api/v1/users", tags=["users"])


def _require_self_or_admin(current_user: User, target_id: str) -> None:
    if current_user.id != target_id and "admin" not in current_user.scopes.split(","):
        raise HTTPException(status_code=403, detail="Insufficient permissions")


@user_router.get("/", response_model=UserListResponse)
async def list_users(
    request: Request,
    limit: int = 20,
    offset: int = 0,
    auth: Auth = Depends(get_auth),
):
    current_user = auth.get_current_user(request)
    if "admin" not in current_user.scopes.split(","):
        raise HTTPException(status_code=403, detail="Insufficient permissions")

    query = auth.db.query(User)
    total = query.count()
    items = query.order_by(User.created_at.desc()).offset(offset).limit(limit).all()
    return UserListResponse(items=items, total=total, limit=limit, offset=offset)


@user_router.get("/{user_id}", response_model=UserResponse)
async def get_user(user_id: str, request: Request, auth: Auth = Depends(get_auth)):
    current_user = auth.get_current_user(request)
    _require_self_or_admin(current_user, user_id)

    user = auth._get_user(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


@user_router.patch("/{user_id}", response_model=UserResponse)
async def update_user(
    user_id: str,
    payload: UserUpdateRequest,
    request: Request,
    auth: Auth = Depends(get_auth),
):
    current_user = auth.get_current_user(request)
    _require_self_or_admin(current_user, user_id)

    user = auth._get_user(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    is_admin = "admin" in current_user.scopes.split(",")

    if payload.email is not None:
        user.email = payload.email
    if payload.is_active is not None:
        if not is_admin:
            raise HTTPException(status_code=403, detail="Only admins can change is_active")
        user.is_active = payload.is_active

    auth._save_user(user)
    return user


@user_router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(user_id: str, request: Request, auth: Auth = Depends(get_auth)):
    current_user = auth.get_current_user(request)
    if "admin" not in current_user.scopes.split(","):
        raise HTTPException(status_code=403, detail="Insufficient permissions")

    user = auth._get_user(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    auth.db.delete(user)
    auth.db.commit()
