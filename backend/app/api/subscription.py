from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from ..dependencies import get_admin_user, get_current_user
from ..services.user_service import User, get_all_users
from ..services.subscription_service import PLANS, status_for, update_user_plan

router = APIRouter(prefix="/api/subscription", tags=["subscription"])


class AdminPlanUpdate(BaseModel):
    tier: str
    ai_limit_override_usd: Optional[float] = None


@router.get("/plans")
async def plans():
    return [{"id": key, **value} for key, value in PLANS.items()]


@router.get("/me")
async def my_subscription(current_user: User = Depends(get_current_user)):
    return status_for(current_user)


@router.post("/checkout")
async def fake_checkout(current_user: User = Depends(get_current_user)):
    return {"ok": False, "code": "PAYMENTS_NOT_CONNECTED", "message": "Płatności nie są jeszcze uruchomione. Plan może obecnie nadać administrator."}


@router.get("/admin/users")
async def admin_subscriptions(_: User = Depends(get_admin_user)):
    return [{"userId": user.id, "username": user.username, **status_for(user)} for user in get_all_users()]


@router.put("/admin/users/{user_id}")
async def admin_update(user_id: int, body: AdminPlanUpdate, _: User = Depends(get_admin_user)):
    try:
        return update_user_plan(user_id, body.tier, body.ai_limit_override_usd)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
