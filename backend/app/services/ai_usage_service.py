"""Cost log of AI calls, shown to the administrator. Nothing is limited by it."""
import json
from datetime import datetime, timezone

from ..database import db


def _period_start() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-01")


def record_usage(user_id: int, amount_usd: float, operation: str, metadata: dict | None = None) -> None:
    with db() as conn:
        conn.execute(
            "INSERT INTO ai_usage (user_id, period_start, amount_usd, operation, metadata) VALUES (?,?,?,?,?)",
            (user_id, _period_start(), max(0.0, float(amount_usd or 0)), operation, json.dumps(metadata or {}, ensure_ascii=False)),
        )


def response_cost(response: dict) -> float:
    """Cost reported by the provider; 0 when it reports none (e.g. a local model)."""
    usage = response.get("usage") or {}
    for value in (usage.get("cost"), response.get("cost"), response.get("total_cost")):
        try:
            if value is not None:
                return max(0.0, float(value))
        except (TypeError, ValueError):
            pass
    return 0.0
