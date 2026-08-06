from fastapi import HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

from .auth.service import decode_token
from .services.user_service import User
from .services.subscription_service import require_ai_budget, require_feature

security = HTTPBearer(auto_error=False)


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
) -> User:
    if not credentials:
        raise HTTPException(status_code=401, detail="Not authenticated")
    user = decode_token(credentials.credentials)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account not active")
    return user


async def get_admin_user(current_user: User = Depends(get_current_user)) -> User:
    if not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Admin access required")
    return current_user


async def get_writable_user(current_user: User = Depends(get_current_user)) -> User:
    """Reject mutations performed with the public demo account."""
    if current_user.is_demo:
        raise HTTPException(status_code=403, detail="Tryb demonstracyjny jest tylko do odczytu")
    return current_user


async def get_premium_writable_user(current_user: User = Depends(get_writable_user)) -> User:
    require_feature(current_user, "bulk_editor")
    return current_user


async def get_statistics_user(current_user: User = Depends(get_current_user)) -> User:
    require_feature(current_user, "statistics")
    return current_user


async def get_ai_editor_user(current_user: User = Depends(get_writable_user)) -> User:
    require_ai_budget(current_user, "ai_editor")
    return current_user


async def get_planner_user(current_user: User = Depends(get_writable_user)) -> User:
    require_ai_budget(current_user, "planner")
    return current_user


async def get_planner_feature_user(current_user: User = Depends(get_writable_user)) -> User:
    require_feature(current_user, "planner")
    return current_user


async def get_gpx_user(current_user: User = Depends(get_writable_user)) -> User:
    require_feature(current_user, "gpx_editor")
    return current_user


async def get_ai_summary_user(current_user: User = Depends(get_writable_user)) -> User:
    require_ai_budget(current_user, "ai_summary")
    return current_user
