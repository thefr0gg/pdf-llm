"""
User CRUD routes.


file: backend/backend/routes/user_route.py
"""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status

from backend.auth.auth import Auth
from backend.auth.dependency import get_auth
from backend.logger import logger
from backend.database.tables import User
from backend.route_models import (
    CreateUserRequest,
    UserResponse,
    UserUpdateRequest,
    UserListResponse,
)

user_router = APIRouter(prefix="/api/v1/users", tags=["users"])


def _require_self_or_admin(current_user: User, target_id: str) -> None:
    if current_user.matricule != target_id and "admin" not in current_user.scopes.split(
        ","
    ):
        raise HTTPException(status_code=403, detail="Insufficient permissions")


def _get_live_user(auth: Auth, matricule: str) -> User:
    user = auth._get_user(matricule)
    if not user or user.deleted_at:
        raise HTTPException(status_code=404, detail="User not found")
    return user


def _log_account_event(
    auth: Auth, request: Request, matricule: str, event_type: str
) -> None:
    """Add to the account's history; address and agent are the administrator's."""
    auth.log_auth_event(
        user_id=matricule,
        event_type=event_type,
        ip=request.client.host if request.client else "unknown",
        user_agent=request.headers.get("user-agent", "")[:512],
    )


@user_router.post("/", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def create_user(
    payload: CreateUserRequest,
    request: Request,
    auth: Auth = Depends(get_auth),
):
    current_user = auth.get_current_user(request)
    if "admin" not in current_user.scopes.split(","):
        raise HTTPException(status_code=403, detail="Insufficient permissions")

    existing = auth._get_user_by_matricule(payload.matricule)
    if existing and not existing.deleted_at:
        raise HTTPException(status_code=400, detail="Matricule already registered")

    # Restoring hands over the account's documents, so it is never implied: a
    # mistyped matricule must not do it.
    if existing and not payload.restore_deleted:
        name = f"{existing.first_name} {existing.family_name}".strip() or "no name"
        raise HTTPException(
            status_code=409,
            detail=(
                f"This matricule belongs to a deleted account ({name}). If it is the same "
                'person, tick "Restaurer un compte supprim\u00e9" to bring it back.'
            ),
        )

    user = existing or User(matricule=payload.matricule)
    user.first_name = payload.first_name.strip() or user.first_name or ""
    user.family_name = payload.family_name.strip() or user.family_name or ""
    if existing:
        user.restored_at = datetime.now(timezone.utc)
    user.password_hash = auth.hash_password(payload.password)
    user.is_active = payload.is_active
    user.scopes = ",".join(
        scope
        for scope, granted in (
            ("admin", payload.is_admin),
            ("reviewer", payload.is_reviewer),
        )
        if granted
    )
    user.deleted_at = None
    user.deleted_by = None
    auth._save_user(user)
    if existing:
        _log_account_event(auth, request, user.matricule, "account_restored")
        logger.info(
            "Account restored: matricule=%r by=%r",
            user.matricule,
            current_user.matricule,
        )
    return user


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

    query = auth.db.query(User).filter(User.deleted_at.is_(None))
    total = query.count()
    items = query.order_by(User.created_at.desc()).offset(offset).limit(limit).all()
    return UserListResponse(items=items, total=total, limit=limit, offset=offset)


@user_router.get("/{matricule}", response_model=UserResponse)
async def get_user(matricule: str, request: Request, auth: Auth = Depends(get_auth)):
    current_user = auth.get_current_user(request)
    _require_self_or_admin(current_user, matricule)

    user = _get_live_user(auth, matricule)
    return user


@user_router.patch("/{matricule}", response_model=UserResponse)
async def update_user(
    matricule: str,
    payload: UserUpdateRequest,
    request: Request,
    auth: Auth = Depends(get_auth),
):
    current_user = auth.get_current_user(request)
    _require_self_or_admin(current_user, matricule)

    user = _get_live_user(auth, matricule)

    is_admin = "admin" in current_user.scopes.split(",")

    if not is_admin:
        if (
            payload.matricule is not None
            or payload.first_name is not None
            or payload.family_name is not None
            or payload.is_active is not None
            or payload.is_reviewer is not None
            or payload.is_admin is not None
        ):
            raise HTTPException(
                status_code=403, detail="Only admins can change account fields"
            )

    # Checked before anything changes: someone must be left to manage accounts.
    if payload.is_admin is False and "admin" in user.scopes.split(","):
        others = auth.db.query(User).filter(
            User.matricule != user.matricule,
            User.deleted_at.is_(None),
            User.is_active.is_(True),
        )
        if not any("admin" in other.scopes.split(",") for other in others):
            raise HTTPException(
                status_code=403,
                detail="The only administrator cannot lose the admin role",
            )

    if payload.matricule is not None:
        new_matricule = payload.matricule.strip()
        if not new_matricule:
            raise HTTPException(status_code=400, detail="Matricule cannot be empty")
        if new_matricule != matricule:
            existing = auth._get_user_by_matricule(new_matricule)
            if existing:
                raise HTTPException(
                    status_code=400, detail="Matricule already registered"
                )

            if auth.db.bind.dialect.name == "sqlite":
                from sqlalchemy import text, update

                auth.db.execute(text("PRAGMA defer_foreign_keys=ON"))
                from backend.database.tables import RefreshToken, AuthLog, UploadedPdf

                auth.db.execute(
                    update(RefreshToken)
                    .where(RefreshToken.user_id == matricule)
                    .values(user_id=new_matricule)
                )
                auth.db.execute(
                    update(AuthLog)
                    .where(AuthLog.user_id == matricule)
                    .values(user_id=new_matricule)
                )
                auth.db.execute(
                    update(UploadedPdf)
                    .where(UploadedPdf.user_id == matricule)
                    .values(user_id=new_matricule)
                )
            user.matricule = new_matricule

    # Roles come first, so demoting and disabling can be done in one request.
    if payload.is_admin is not None or payload.is_reviewer is not None:
        scopes = set(filter(None, user.scopes.split(",")))
        for scope, granted in (
            ("admin", payload.is_admin),
            ("reviewer", payload.is_reviewer),
        ):
            if granted:
                scopes.add(scope)
            elif granted is False:
                scopes.discard(scope)
        new_scopes = ",".join(sorted(scopes))
        if new_scopes != user.scopes:
            user.scopes = new_scopes
            _log_account_event(auth, request, matricule, "role_changed")
            logger.info(
                "Role changed: matricule=%r scopes=%r by=%r",
                matricule,
                new_scopes,
                current_user.matricule,
            )

    if payload.first_name is not None:
        user.first_name = payload.first_name.strip()
    if payload.family_name is not None:
        user.family_name = payload.family_name.strip()
    if payload.is_active is not None:
        if not is_admin:
            raise HTTPException(
                status_code=403, detail="Only admins can change is_active"
            )
        if not payload.is_active and "admin" in user.scopes.split(","):
            raise HTTPException(
                status_code=403, detail="Administrator accounts cannot be disabled"
            )
        user.is_active = payload.is_active
        if not payload.is_active:
            auth.revoke_all_user_tokens(matricule)
    if payload.new_password is not None:
        if not is_admin:
            raise HTTPException(
                status_code=403, detail="Only admins can change account passwords"
            )
        user.password_hash = auth.hash_password(payload.new_password)
        auth.revoke_all_user_tokens(user.matricule)

    auth._save_user(user)
    return user


@user_router.delete("/{matricule}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(matricule: str, request: Request, auth: Auth = Depends(get_auth)):
    current_user = auth.get_current_user(request)
    if "admin" not in current_user.scopes.split(","):
        raise HTTPException(status_code=403, detail="Insufficient permissions")

    user = _get_live_user(auth, matricule)

    # As with disabling.
    if "admin" in user.scopes.split(","):
        raise HTTPException(
            status_code=403, detail="Administrator accounts cannot be deleted"
        )

    user.is_active = False
    user.deleted_at = datetime.now(timezone.utc)
    user.deleted_by = current_user.matricule
    auth._save_user(user)
    auth.revoke_all_user_tokens(matricule)
    _log_account_event(auth, request, matricule, "account_deleted")
    logger.info(
        "Account deleted: matricule=%r by=%r", matricule, current_user.matricule
    )
