from fastapi import APIRouter, HTTPException, Depends, BackgroundTasks, Query, Request
from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address)

from .schemas import LoginRequest, RegisterRequest, TokenResponse, AuthStatus, UserInfo
from .service import create_access_token, decode_token
from ..dependencies import get_current_user
from ..services.user_service import (
    User, create_user, get_user_by_username, get_user_by_email,
    get_user_by_activation_token, activate_user, has_any_admin,
    verify_password, get_smtp_settings, get_demo_user,
)
from ..services.email_service import send_registration_notification
from ..config import settings

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.get("/status", response_model=AuthStatus)
async def auth_status():
    return AuthStatus(setup_required=not has_any_admin())


@router.get("/demo", response_model=TokenResponse)
async def demo_login():
    demo = get_demo_user()
    if not demo:
        raise HTTPException(503, "Demo user not initialized")
    return TokenResponse(access_token=create_access_token(demo))


@router.post("/register")
@limiter.limit("5/minute")
async def register(req: Request, request: RegisterRequest, bg: BackgroundTasks):
    if len(request.username) < 2:
        raise HTTPException(422, "Nazwa użytkownika jest za krótka (min. 2 znaki)")
    if len(request.password) < 6:
        raise HTTPException(422, "Hasło jest za krótkie (min. 6 znaków)")
    if get_user_by_username(request.username):
        raise HTTPException(409, "Ta nazwa użytkownika jest już zajęta")
    if get_user_by_email(request.email):
        raise HTTPException(409, "Ten adres email jest już zarejestrowany")

    first_admin = not has_any_admin()
    user = create_user(
        username=request.username,
        email=request.email,
        password=request.password,
        is_admin=first_admin,
        is_active=first_admin,
        is_approved=first_admin,
    )

    if first_admin:
        token = create_access_token(user)
        return TokenResponse(access_token=token)

    # Notify admins if SMTP configured
    cfg = get_smtp_settings()
    if cfg.get("smtp_host") and cfg.get("smtp_admin_email"):
        bg.add_task(
            send_registration_notification,
            cfg["smtp_admin_email"], request.username, request.email
        )

    return {
        "status": "pending",
        "message": "Konto zostało założone. Poczekaj na zatwierdzenie przez administratora — "
                   "po zatwierdzeniu otrzymasz email z linkiem aktywacyjnym.",
    }


@router.post("/login", response_model=TokenResponse)
@limiter.limit("10/minute")
async def login(req: Request, request: LoginRequest):
    user = get_user_by_username(request.username) or get_user_by_email(request.username)
    if not user or not verify_password(request.password, user.hashed_password):
        raise HTTPException(401, "Nieprawidłowa nazwa użytkownika lub hasło")
    if not user.is_approved:
        raise HTTPException(403, "Konto czeka na zatwierdzenie przez administratora")
    if not user.is_active:
        raise HTTPException(403, "Konto nie zostało jeszcze aktywowane — sprawdź email")
    return TokenResponse(access_token=create_access_token(user))


@router.get("/activate")
async def activate(token: str = Query(...)):
    user = get_user_by_activation_token(token)
    if not user:
        raise HTTPException(400, "Nieprawidłowy lub wygasły link aktywacyjny")
    activate_user(user.id)
    # Refresh user and issue token
    from ..services.user_service import get_user_by_id
    refreshed = get_user_by_id(user.id)
    return TokenResponse(access_token=create_access_token(refreshed))


@router.get("/me", response_model=UserInfo)
async def get_me(current_user: User = Depends(get_current_user)):
    return UserInfo(
        id=current_user.id, username=current_user.username, email=current_user.email,
        is_admin=current_user.is_admin, is_active=current_user.is_active,
        is_approved=current_user.is_approved,
    )
