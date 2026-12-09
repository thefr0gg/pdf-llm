"""
Authentication routes: register, login, logout, refresh, me.


file: backend/backend/routes/auth_route.py
"""

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import ORJSONResponse

from backend.auth.auth import Auth
from backend.auth.dependency import get_auth
from backend.database.tables import User
from backend.settings import settings
from backend.route_models import (
    RegisterRequest,
    LoginRequest,
    UserResponse,
    MessageResponse,
)
from backend.rate_limiter.depends import RateLimiter

# Logger
from backend.logger import logger

auth_router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


def _set_auth_cookies(response: Response, access_token: str, refresh_token: str) -> None:
    response.set_cookie(
        key="access_token",
        value=access_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=settings.access_token_expire_minutes * 60,
        path="/",
    )
    response.set_cookie(
        key="refresh_token",
        value=refresh_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=settings.refresh_token_expire_days * 24 * 60 * 60,
        path="/",
    )


def _user_scopes(user: User) -> list[str]:
    return [s for s in user.scopes.split(",") if s]


@auth_router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(RateLimiter(times=5, minutes=1))],
)
async def register(payload: RegisterRequest, auth: Auth = Depends(get_auth)):
    existing = auth._get_user_by_matricule(payload.matricule)
    if existing:
        raise HTTPException(status_code=400, detail="Matricule already registered")

    user = User(
        matricule=payload.matricule,
        password_hash=auth.hash_password(payload.password),
    )
    auth._save_user(user)
    logger.info(f"New user registered: {user.matricule}")
    return user


@auth_router.post(
    "/login",
    response_model=UserResponse,
    dependencies=[Depends(RateLimiter(times=10, minutes=1))],
)
async def login(
    payload: LoginRequest,
    response: Response,
    request: Request,
    auth: Auth = Depends(get_auth),
):
    user = auth.authenticate_user(payload.matricule, payload.password)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid matricule or password")

    access_token = auth.create_access_token(user.matricule, _user_scopes(user))
    refresh_token = auth.create_refresh_token(user.matricule, device_id=request.client.host if request.client else "unknown")
    _set_auth_cookies(response, access_token, refresh_token)

    auth.log_auth_event(
        user_id=user.matricule,
        event_type="login",
        ip=request.client.host if request.client else "unknown",
        user_agent=request.headers.get("user-agent", ""),
    )

    return user


@auth_router.post("/logout", response_model=MessageResponse)
async def logout(request: Request, response: Response, auth: Auth = Depends(get_auth)):
    refresh_token = request.cookies.get("refresh_token")
    if refresh_token:
        try:
            data = auth.verify_refresh_token(refresh_token)
            auth.revoke_refresh_token(data.token_id)
        except HTTPException:
            pass

    response.delete_cookie("access_token", path="/")
    response.delete_cookie("refresh_token", path="/")
    return MessageResponse(message="Logged out")


@auth_router.post("/refresh", response_model=MessageResponse)
async def refresh(request: Request, response: Response, auth: Auth = Depends(get_auth)):
    refresh_token = request.cookies.get("refresh_token")
    if not refresh_token:
        raise HTTPException(status_code=401, detail="Missing refresh token")

    new_refresh_token = auth.rotate_refresh_token(refresh_token)
    data = auth.verify_refresh_token(new_refresh_token)
    user = auth._get_user(data.user_id)
    if not user:
        raise HTTPException(status_code=401, detail="User not found")

    access_token = auth.create_access_token(user.matricule, _user_scopes(user))
    _set_auth_cookies(response, access_token, new_refresh_token)
    return MessageResponse(message="Token refreshed")


@auth_router.get("/me", response_model=UserResponse)
async def me(request: Request, auth: Auth = Depends(get_auth)):
    return auth.get_current_user(request)
