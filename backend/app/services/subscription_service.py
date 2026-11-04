"""Subscription entitlements and monthly AI-credit accounting."""
from datetime import datetime, timezone
import json
from typing import Any

from fastapi import HTTPException

from ..database import db
from .user_service import User, get_user_by_id


PLANS: dict[str, dict[str, Any]] = {
    "free": {"name": "Free", "pricePln": 0.0, "aiLimitUsd": 0.0},
    "premium": {"name": "Premium", "pricePln": 24.99, "aiLimitUsd": 3.0},
    "premium_plus": {"name": "Premium Plus", "pricePln": 40.99, "aiLimitUsd": 5.0},
    "premium_max": {"name": "Premium Max", "pricePln": 99.99, "aiLimitUsd": 15.0},
}

PREMIUM_FEATURES = {"ai_editor", "planner", "bulk_editor", "gpx_editor", "ai_summary", "recorder_ai"}


def _period_start(now: datetime | None = None) -> str:
    return (now or datetime.now(timezone.utc)).strftime("%Y-%m-01")


def _next_renewal(now: datetime | None = None) -> str:
    current = now or datetime.now(timezone.utc)
    if current.month == 12:
        return f"{current.year + 1}-01-01T00:00:00Z"
    return f"{current.year}-{current.month + 1:02d}-01T00:00:00Z"


def effective_limit(user: User) -> float | None:
    if user.is_admin:
        return None
    if user.ai_limit_override_usd is not None:
        return max(0.0, float(user.ai_limit_override_usd))
    return float(PLANS.get(user.plan_tier, PLANS["free"])["aiLimitUsd"])


def used_this_month(user_id: int) -> float:
    with db() as conn:
        row = conn.execute(
            "SELECT COALESCE(SUM(amount_usd), 0) FROM ai_usage WHERE user_id=? AND period_start=?",
            (user_id, _period_start()),
        ).fetchone()
    return round(float(row[0] if row else 0), 6)


def has_feature(user: User, feature: str) -> bool:
    if user.is_admin:
        return True
    if feature == "statistics":
        return not user.is_demo
    if feature in PREMIUM_FEATURES:
        return not user.is_demo and user.plan_tier != "free"
    return True


def status_for(user: User) -> dict[str, Any]:
    limit = effective_limit(user)
    used = used_this_month(user.id)
    plan = PLANS.get(user.plan_tier, PLANS["free"])
    return {
        "tier": "admin" if user.is_admin else user.plan_tier,
        "planName": "Administrator" if user.is_admin else plan["name"],
        "pricePln": None if user.is_admin else plan["pricePln"],
        "isPremium": bool(user.is_admin or user.plan_tier != "free"),
        "isAdmin": user.is_admin,
        "isDemo": user.is_demo,
        "ai": {
            "limitUsd": limit,
            "usedUsd": used,
            "remainingUsd": None if limit is None else round(max(0.0, limit - used), 6),
            "renewsAt": _next_renewal(),
            "unlimited": limit is None,
        },
        "features": {feature: has_feature(user, feature) for feature in (*sorted(PREMIUM_FEATURES), "statistics")},
    }


def require_feature(user: User, feature: str) -> None:
    if not has_feature(user, feature):
        detail = "Ta funkcja jest dostępna w planie Premium."
        if user.is_demo:
            detail = "Tryb demo pozwala obejrzeć tę funkcję, ale nie wykonywać operacji."
        raise HTTPException(status_code=402, detail=detail)


def require_ai_budget(user: User, feature: str) -> None:
    require_feature(user, feature)
    limit = effective_limit(user)
    if limit is not None and used_this_month(user.id) >= limit:
        raise HTTPException(status_code=402, detail=f"Miesięczny limit AI został wykorzystany. Odnowi się {_next_renewal()[:10]}.")


def record_usage(user_id: int, amount_usd: float, operation: str, metadata: dict | None = None) -> None:
    with db() as conn:
        conn.execute(
            "INSERT INTO ai_usage (user_id, period_start, amount_usd, operation, metadata) VALUES (?,?,?,?,?)",
            (user_id, _period_start(), max(0.0, float(amount_usd or 0)), operation, json.dumps(metadata or {}, ensure_ascii=False)),
        )


def response_cost(response: dict) -> float:
    usage = response.get("usage") or {}
    for value in (usage.get("cost"), response.get("cost"), response.get("total_cost")):
        try:
            if value is not None:
                return max(0.0, float(value))
        except (TypeError, ValueError):
            pass
    return 0.01


def update_user_plan(user_id: int, tier: str, limit_override: float | None = None) -> dict[str, Any]:
    if tier not in PLANS:
        raise ValueError("Nieprawidłowy plan")
    if not get_user_by_id(user_id):
        raise ValueError("Użytkownik nie istnieje")
    with db() as conn:
        conn.execute(
            "UPDATE users SET plan_tier=?, ai_limit_override_usd=?, "
            "subscription_started_at=CASE WHEN plan_tier<>? THEN strftime('%Y-%m-%dT%H:%M:%SZ','now') ELSE subscription_started_at END WHERE id=?",
            (tier, limit_override, tier, user_id),
        )
    return status_for(get_user_by_id(user_id))
