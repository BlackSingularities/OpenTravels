import json
from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt
from jose import JWTError, jwt

from ..config import settings


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode(), hashed.encode())


def create_access_token(username: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(hours=settings.jwt_expire_hours)
    payload = {"sub": username, "exp": expire}
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_token(token: str) -> Optional[str]:
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        return payload.get("sub")
    except JWTError:
        return None


def is_setup_required() -> bool:
    return not settings.user_file.exists()


def load_user() -> Optional[dict]:
    if not settings.user_file.exists():
        return None
    with open(settings.user_file, "r", encoding="utf-8") as f:
        return json.load(f)


def save_user(username: str, password: str) -> None:
    settings.user_file.parent.mkdir(parents=True, exist_ok=True)
    user = {"username": username, "password_hash": hash_password(password)}
    with open(settings.user_file, "w", encoding="utf-8") as f:
        json.dump(user, f, ensure_ascii=False, indent=2)


def authenticate_user(username: str, password: str) -> Optional[str]:
    user = load_user()
    if not user:
        return None
    if user["username"] != username:
        return None
    if not verify_password(password, user["password_hash"]):
        return None
    return username
