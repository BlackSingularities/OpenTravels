"""Trip plan generator — proposals built from the user's own travel history.

Generation calls OpenRouter and several third-party APIs, so it is rate-limited
like the AI editor. Plans live in their own table and only become real travel
records when the user explicitly converts selected pieces of them.
"""
from typing import Any, Dict

from fastapi import APIRouter, Body, Depends, HTTPException, Request
from slowapi import Limiter
from slowapi.util import get_remote_address

from .. import i18n
from ..dependencies import get_current_user
from ..services.user_service import User, get_effective_user_id
from ..services import trip_planner_service as svc
from ..services.travel_style_service import build_style_profile

router = APIRouter(prefix="/api/planner", tags=["planner"])
limiter = Limiter(key_func=get_remote_address)


@router.get("/style")
async def get_style_profile(current_user: User = Depends(get_current_user)):
    """What the planner knows about how this user travels."""
    profile = build_style_profile(get_effective_user_id(current_user.id))
    return {**profile, "signals": i18n.localize(profile["signals"])}


@router.get("/plans")
async def list_plans(current_user: User = Depends(get_current_user)):
    return svc.list_plans(get_effective_user_id(current_user.id))


@router.get("/plans/{plan_id}")
async def get_plan(plan_id: str, current_user: User = Depends(get_current_user)):
    plan = svc.get_plan(get_effective_user_id(current_user.id), plan_id)
    if plan is None:
        raise HTTPException(404, "Nie znaleziono planu")
    return plan


@router.post("/generate")
@limiter.limit("10/minute")
async def generate(
    request: Request,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    try:
        return svc.generate_plan(get_effective_user_id(current_user.id), body)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    except RuntimeError as exc:
        raise HTTPException(502, str(exc))


@router.put("/plans/{plan_id}")
async def update_plan(
    plan_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    ok = svc.update_plan(get_effective_user_id(current_user.id), plan_id, body)
    if not ok:
        raise HTTPException(404, "Nie znaleziono planu")
    return {"ok": True}


@router.delete("/plans/{plan_id}")
async def delete_plan(plan_id: str, current_user: User = Depends(get_current_user)):
    if not svc.delete_plan(get_effective_user_id(current_user.id), plan_id):
        raise HTTPException(404, "Nie znaleziono planu")
    return {"ok": True}


@router.post("/plans/{plan_id}/regenerate")
@limiter.limit("15/minute")
async def regenerate(
    request: Request,
    plan_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    try:
        return svc.regenerate_section(
            get_effective_user_id(current_user.id),
            plan_id,
            str(body.get("section") or ""),
            str(body.get("instruction") or ""),
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    except RuntimeError as exc:
        raise HTTPException(502, str(exc))


@router.post("/plans/{plan_id}/convert")
async def convert(
    plan_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    """Create a real travel from the ticked parts of a plan."""
    try:
        return svc.convert_plan(get_effective_user_id(current_user.id), plan_id, body or {})
    except ValueError as exc:
        raise HTTPException(400, str(exc))
