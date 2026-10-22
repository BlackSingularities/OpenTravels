from fastapi import APIRouter, HTTPException, Depends, BackgroundTasks, Query, Request
from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address)

from .schemas import (
    LoginRequest, RegisterRequest, TokenResponse, AuthStatus, UserInfo,
    ForgotPasswordRequest, ResetPasswordRequest, ChangePasswordRequest,
)
from .service import create_access_token, decode_token
from ..dependencies import get_current_user
from ..services.user_service import (
    User, create_user, get_user_by_username, get_user_by_email,
    get_user_by_activation_token, activate_user, has_any_admin,
    verify_password, get_smtp_settings, get_demo_user, get_user_by_id,
    is_awaiting_activation, is_expired, record_login, create_reset_token,
    get_user_by_reset_token, set_password,
)
from ..services.email_service import send_registration_notification, send_password_reset_email
from starlette.concurrency import run_in_threadpool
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
async def register(request: Request, body: RegisterRequest, bg: BackgroundTasks):
    if len(body.username) < 2:
        raise HTTPException(422, "Nazwa użytkownika jest za krótka (min. 2 znaki)")
    if len(body.password) < 6:
        raise HTTPException(422, "Hasło jest za krótkie (min. 6 znaków)")
    if get_user_by_username(body.username):
        raise HTTPException(409, "Ta nazwa użytkownika jest już zajęta")
    if get_user_by_email(body.email):
        raise HTTPException(409, "Ten adres email jest już zarejestrowany")

    first_admin = not has_any_admin()
    user = create_user(
        username=body.username,
        email=body.email,
        password=body.password,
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
            cfg["smtp_admin_email"], body.username, body.email
        )

    return {
        "status": "pending",
        "message": "Konto zostało założone. Poczekaj na zatwierdzenie przez administratora — "
                   "po zatwierdzeniu otrzymasz email z linkiem aktywacyjnym.",
    }


@router.post("/login", response_model=TokenResponse)
@limiter.limit("10/minute")
async def login(request: Request, body: LoginRequest):
    user = get_user_by_username(body.username) or get_user_by_email(body.username)
    if not user or not verify_password(body.password, user.hashed_password):
        raise HTTPException(401, "Nieprawidłowa nazwa użytkownika lub hasło")
    if not user.is_approved:
        raise HTTPException(403, "Konto czeka na zatwierdzenie przez administratora")
    if not user.is_active:
        if is_awaiting_activation(user):
            raise HTTPException(403, "Konto nie zostało jeszcze aktywowane — sprawdź email lub poproś administratora o link")
        raise HTTPException(403, "Konto zostało zablokowane przez administratora")
    record_login(user.id)
    return TokenResponse(access_token=create_access_token(user))


@router.post("/forgot-password")
@limiter.limit("3/minute")
async def forgot_password(request: Request, body: ForgotPasswordRequest):
    """Always answers the same way, so it can't be used to probe for accounts."""
    ident = body.email.strip()
    user = get_user_by_email(ident) or get_user_by_username(ident)
    if user and not user.is_demo and user.is_approved and (user.is_active or is_awaiting_activation(user)):
        token = create_reset_token(user.id)
        url = f"{settings.app_base_url}/reset-password?token={token}"
        await run_in_threadpool(send_password_reset_email, user.email, user.username, url)
    return {
        "status": "ok",
        "message": "Jeśli konto istnieje, wysłaliśmy na jego adres link do ustawienia nowego hasła. "
                   "Nie dotarł? Administrator może wygenerować link ręcznie.",
    }


@router.get("/reset-password")
async def check_reset_token(token: str = Query(...)):
    user = get_user_by_reset_token(token)
    if not user:
        raise HTTPException(400, "Link do zmiany hasła jest nieprawidłowy, wygasł albo został już użyty")
    return {"username": user.username, "expires_at": user.reset_token_expires_at}


@router.post("/reset-password", response_model=TokenResponse)
@limiter.limit("10/minute")
async def reset_password(request: Request, body: ResetPasswordRequest):
    user = get_user_by_reset_token(body.token)
    if not user:
        raise HTTPException(400, "Link do zmiany hasła jest nieprawidłowy, wygasł albo został już użyty")
    if len(body.password) < 6:
        raise HTTPException(422, "Hasło jest za krótkie (min. 6 znaków)")
    set_password(user.id, body.password)
    # A reset link proves control of the mailbox, so it also completes a pending activation.
    if is_awaiting_activation(user):
        activate_user(user.id)
    refreshed = get_user_by_id(user.id)
    if not refreshed.is_active:
        raise HTTPException(403, "Hasło zmienione, ale konto jest zablokowane przez administratora")
    record_login(user.id)
    return TokenResponse(access_token=create_access_token(refreshed))


@router.post("/change-password")
async def change_password(body: ChangePasswordRequest, current_user: User = Depends(get_current_user)):
    if current_user.is_demo:
        raise HTTPException(403, "Tryb demonstracyjny jest tylko do odczytu")
    if not verify_password(body.current_password, current_user.hashed_password):
        raise HTTPException(400, "Obecne hasło jest nieprawidłowe")
    if len(body.new_password) < 6:
        raise HTTPException(422, "Hasło jest za krótkie (min. 6 znaków)")
    set_password(current_user.id, body.new_password)
    return TokenResponse(access_token=create_access_token(get_user_by_id(current_user.id)))


@router.get("/activate")
async def activate(token: str = Query(...)):
    user = get_user_by_activation_token(token)
    if not user:
        raise HTTPException(400, "Nieprawidłowy lub już użyty link aktywacyjny")
    if is_expired(user.activation_token_expires_at):
        raise HTTPException(400, "Link aktywacyjny wygasł — poproś administratora o nowy")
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
