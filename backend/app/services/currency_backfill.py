"""Idempotently persist PLN conversions on all existing money-bearing records."""
from __future__ import annotations

import json
import logging

from ..database import db
from .derived_fields import compute_money_fields


logger = logging.getLogger(__name__)


def backfill_currency_conversions() -> dict[str, int]:
    changed = {"flights": 0, "car_trips": 0, "other_transports": 0, "expenses": 0,
               "souvenirs": 0, "accommodations": 0}
    with db() as conn:
        for table in ("flights", "car_trips", "other_transports", "expenses", "souvenirs"):
            try:
                rows = conn.execute(
                    f"SELECT id, user_id, data FROM {table} "
                    "WHERE user_id NOT IN (SELECT id FROM users WHERE is_demo=1)"
                ).fetchall()
            except Exception:
                continue
            for row in rows:
                try:
                    item = json.loads(row["data"])
                except (TypeError, json.JSONDecodeError):
                    continue
                before = json.dumps(item, sort_keys=True, ensure_ascii=False)
                compute_money_fields(table, item)
                after = json.dumps(item, sort_keys=True, ensure_ascii=False)
                if after == before:
                    continue
                conn.execute(
                    f"UPDATE {table} SET data=? WHERE id=? AND user_id=?",
                    (json.dumps(item, ensure_ascii=False), row["id"], row["user_id"]),
                )
                changed[table] += 1

        for row in conn.execute(
            "SELECT id, user_id, data FROM travels "
            "WHERE user_id NOT IN (SELECT id FROM users WHERE is_demo=1)"
        ).fetchall():
            try:
                travel = json.loads(row["data"])
            except (TypeError, json.JSONDecodeError):
                continue
            travel_changed = False
            for accommodation in travel.get("accommodation") or []:
                before = json.dumps(accommodation, sort_keys=True, ensure_ascii=False)
                compute_money_fields("accommodation", accommodation)
                if json.dumps(accommodation, sort_keys=True, ensure_ascii=False) != before:
                    changed["accommodations"] += 1
                    travel_changed = True
            if travel_changed:
                conn.execute(
                    "UPDATE travels SET data=? WHERE id=? AND user_id=?",
                    (json.dumps(travel, ensure_ascii=False), row["id"], row["user_id"]),
                )

    total = sum(changed.values())
    if total:
        logger.info("Persisted currency conversions for %s records: %s", total, changed)
    return changed
