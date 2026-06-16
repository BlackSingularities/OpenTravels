from fastapi import APIRouter, HTTPException, Depends

from .schemas import LoginRequest, RegisterRequest, TokenResponse, AuthStatus, UserInfo
from .service import (
    is_setup_required, authenticate_user, create_access_token,
    save_user, load_user
)
from ..dependencies import get_current_user
from ..config import settings

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.get("/status", response_model=AuthStatus)
async def auth_status():
    return AuthStatus(setup_required=is_setup_required())


@router.post("/register", response_model=TokenResponse)
async def register(request: RegisterRequest):
    if not is_setup_required():
        raise HTTPException(status_code=409, detail="Account already exists")
    if not request.username or len(request.username) < 2:
        raise HTTPException(status_code=422, detail="Username too short")
    if not request.password or len(request.password) < 6:
        raise HTTPException(status_code=422, detail="Password must be at least 6 characters")
    save_user(request.username, request.password)
    token = create_access_token(request.username)
    return TokenResponse(access_token=token)


@router.post("/login", response_model=TokenResponse)
async def login(request: LoginRequest):
    if is_setup_required():
        raise HTTPException(status_code=400, detail="No account registered yet")
    username = authenticate_user(request.username, request.password)
    if not username:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    token = create_access_token(username)
    return TokenResponse(access_token=token)


@router.get("/me", response_model=UserInfo)
async def get_me(current_user: str = Depends(get_current_user)):
    return UserInfo(username=current_user)


@router.delete("/account")
async def delete_account(current_user: str = Depends(get_current_user)):
    if settings.user_file.exists():
        settings.user_file.unlink()
    return {"detail": "Account deleted"}
