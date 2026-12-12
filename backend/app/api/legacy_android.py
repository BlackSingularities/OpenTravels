"""Answers the Android app released before modules still asks for.

Public links and paid plans are gone; without these two routes its trip and
account screens would show an error. Remove with the app that pairs by code.
"""
from fastapi import APIRouter, Depends

from .. import modules
from ..dependencies import get_current_user
from ..services.user_service import User

router = APIRouter(tags=["legacy-android"])


@router.get("/api/travels/{travel_id}/shares")
async def no_shares(travel_id: str, _: User = Depends(get_current_user)):
    return []


@router.get("/api/subscription/me")
async def everything_included(current_user: User = Depends(get_current_user)):
    ai, recorder = modules.is_active("ai"), modules.is_active("recorder")
    return {
        "tier": "admin" if current_user.is_admin else "free",
        "planName": "Administrator" if current_user.is_admin else "Konto",
        "pricePln": None,
        "isPremium": True,
        "isAdmin": current_user.is_admin,
        "isDemo": False,
        "ai": {"limitUsd": None, "usedUsd": 0, "remainingUsd": None, "renewsAt": "", "unlimited": True},
        "features": {
            "ai_editor": ai, "ai_summary": ai, "planner": ai, "recorder_ai": ai and recorder,
            "bulk_editor": True, "gpx_editor": True, "statistics": True,
        },
    }
