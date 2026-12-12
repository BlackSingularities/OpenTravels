from pydantic import BaseModel, EmailStr
from typing import Optional


class LoginRequest(BaseModel):
    username: str
    password: str


class RegisterRequest(BaseModel):
    username: str
    email: str
    password: str
    invite: Optional[str] = None


class ForgotPasswordRequest(BaseModel):
    email: str  # e-mail or username


class ResetPasswordRequest(BaseModel):
    token: str
    password: str


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class AuthStatus(BaseModel):
    setup_required: bool
    authenticated: bool = False


class UserInfo(BaseModel):
    id: int
    username: str
    email: str
    is_admin: bool
    is_active: bool
    is_approved: bool
