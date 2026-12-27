"""
User CRUD routes.


file: backend/backend/routes/user_route.py
"""

from fastapi import APIRouter, Depends, HTTPException, Request, status

from backend.auth.auth import Auth
from backend.auth.dependency import get_auth
from backend.logger import logger
from backend.database.tables import AuthLog, PdfExtraction, RefreshToken, UploadedPdf, User
from backend.settings import settings
from backend.storage.pdf_storage import PdfStorageManager
from backend.route_models import (
    CreateUserRequest,
    UserResponse,
    UserUpdateRequest,
    UserListResponse,
)

user_router = APIRouter(prefix="/api/v1/users", tags=["users"])


def _require_self_or_admin(current_user: User, target_id: str) -> None:
    if current_user.matricule != target_id and "admin" not in current_user.scopes.split(","):
        raise HTTPException(status_code=403, detail="Insufficient permissions")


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
    if existing:
        raise HTTPException(status_code=400, detail="Matricule already registered")

    user = User(
        matricule=payload.matricule,
        first_name=payload.first_name.strip(),
        family_name=payload.family_name.strip(),
        password_hash=auth.hash_password(payload.password),
        is_active=payload.is_active,
        scopes=",".join(
            scope
            for scope, granted in (
                ("admin", payload.is_admin),
                ("reviewer", payload.is_reviewer),
            )
            if granted
        ),
    )
    auth._save_user(user)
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

    query = auth.db.query(User)
    total = query.count()
    items = query.order_by(User.created_at.desc()).offset(offset).limit(limit).all()
    return UserListResponse(items=items, total=total, limit=limit, offset=offset)


@user_router.get("/{matricule}", response_model=UserResponse)
async def get_user(matricule: str, request: Request, auth: Auth = Depends(get_auth)):
    current_user = auth.get_current_user(request)
    _require_self_or_admin(current_user, matricule)

    user = auth._get_user(matricule)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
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

    user = auth._get_user(matricule)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    is_admin = "admin" in current_user.scopes.split(",")

    if not is_admin:
        if (
            payload.matricule is not None
            or payload.first_name is not None
            or payload.family_name is not None
            or payload.is_active is not None
            or payload.is_reviewer is not None
        ):
            raise HTTPException(status_code=403, detail="Only admins can change account fields")

    if payload.matricule is not None:
        new_matricule = payload.matricule.strip()
        if not new_matricule:
            raise HTTPException(status_code=400, detail="Matricule cannot be empty")
        if new_matricule != matricule:
            existing = auth._get_user_by_matricule(new_matricule)
            if existing:
                raise HTTPException(status_code=400, detail="Matricule already registered")

            if auth.db.bind.dialect.name == "sqlite":
                from sqlalchemy import text, update
                auth.db.execute(text("PRAGMA defer_foreign_keys=ON"))
                from backend.database.tables import RefreshToken, AuthLog, UploadedPdf

                auth.db.execute(update(RefreshToken).where(RefreshToken.user_id == matricule).values(user_id=new_matricule))
                auth.db.execute(update(AuthLog).where(AuthLog.user_id == matricule).values(user_id=new_matricule))
                auth.db.execute(update(UploadedPdf).where(UploadedPdf.user_id == matricule).values(user_id=new_matricule))
            user.matricule = new_matricule

    if payload.first_name is not None:
        user.first_name = payload.first_name.strip()
    if payload.family_name is not None:
        user.family_name = payload.family_name.strip()
    if payload.is_active is not None:
        if not is_admin:
            raise HTTPException(status_code=403, detail="Only admins can change is_active")
        if not payload.is_active and "admin" in user.scopes.split(","):
            raise HTTPException(status_code=403, detail="Administrator accounts cannot be disabled")
        user.is_active = payload.is_active
        if not payload.is_active:
            auth.revoke_all_user_tokens(matricule)
    if payload.is_reviewer is not None:
        scopes = set(filter(None, user.scopes.split(",")))
        if payload.is_reviewer:
            scopes.add("reviewer")
        else:
            scopes.discard("reviewer")
        user.scopes = ",".join(sorted(scopes))
    if payload.new_password is not None:
        if not is_admin:
            raise HTTPException(status_code=403, detail="Only admins can change account passwords")
        user.password_hash = auth.hash_password(payload.new_password)
        auth.revoke_all_user_tokens(user.matricule)

    auth._save_user(user)
    return user


@user_router.delete("/{matricule}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(matricule: str, request: Request, auth: Auth = Depends(get_auth)):
    current_user = auth.get_current_user(request)
    if "admin" not in current_user.scopes.split(","):
        raise HTTPException(status_code=403, detail="Insufficient permissions")

    user = auth._get_user(matricule)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    # As with disabling. Deleting the bootstrap administrator would also free
    # its matricule for public registration, to be promoted at the next start.
    if "admin" in user.scopes.split(","):
        raise HTTPException(status_code=403, detail="Administrator accounts cannot be deleted")

    pdfs = auth.db.query(UploadedPdf).filter(UploadedPdf.user_id == matricule).all()
    stored_names = [pdf.stored_name for pdf in pdfs]
    # Sessions and sign-in records do not cascade in the database.
    for model in (RefreshToken, AuthLog):
        auth.db.query(model).filter(model.user_id == matricule).delete(
            synchronize_session=False
        )
    auth.db.query(PdfExtraction).filter(
        PdfExtraction.pdf_id.in_([pdf.id for pdf in pdfs])
    ).delete(synchronize_session=False)
    for pdf in pdfs:
        auth.db.delete(pdf)
    auth.db.flush()
    auth.db.delete(user)
    auth.db.commit()

    logger.info("Account deleted: matricule=%s by=%s", matricule, current_user.matricule)

    # Files go last, so a failed delete cannot leave records without files.
    storage = PdfStorageManager(settings.pdf_storage_dir, settings.pdf_max_bytes)
    for stored_name in stored_names:
        try:
            storage.delete(stored_name)
        except FileNotFoundError:
            pass
