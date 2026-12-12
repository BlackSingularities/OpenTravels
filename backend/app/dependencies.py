from typing import Optional

from fastapi import HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

from .auth.service import decode_token
from .services import device_service
from .services.user_service import User

security = HTTPBearer(auto_error=False)


def user_from_token(token: str) -> Optional[User]:
    """The web app carries a session JWT, a paired phone its own key."""
    if token.startswith(device_service.KEY_PREFIX):
        return device_service.authenticate(token)
    return decode_token(token)


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
) -> User:
    if not credentials:
        raise HTTPException(status_code=401, detail="Not authenticated")
    user = user_from_token(credentials.credentials)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account not active")
    return user


async def get_admin_user(current_user: User = Depends(get_current_user)) -> User:
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Admin access required")
    return current_user
