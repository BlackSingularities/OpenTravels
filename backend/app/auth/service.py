from datetime import datetime, timedelta, timezone
from typing import Optional

from jose import JWTError, jwt

from ..config import settings
from ..services.user_service import User, get_user_by_id


def create_access_token(user: User) -> str:
    expire = datetime.now(timezone.utc) + timedelta(hours=settings.jwt_expire_hours)
    payload = {
        "sub": str(user.id),
        "username": user.username,
        "is_admin": user.is_admin,
        "is_demo": user.is_demo,
        "tv": user.token_version,
        "exp": expire,
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_token(token: str) -> Optional[User]:
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        user_id = int(payload.get("sub", 0))
        if not user_id:
            return None
        user = get_user_by_id(user_id)
        # Tokens minted before a password change / "log out everywhere" are dead.
        if user and int(payload.get("tv", 0)) != user.token_version:
            return None
        return user
    except (JWTError, ValueError):
        return None
