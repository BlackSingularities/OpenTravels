"""Read helpers for the canonical data model.

The DB is canonicalized by ``migrations/canonical_model.py`` (run at startup), but
these helpers stay tolerant of the legacy Polish-keyed shapes so reads never break
during a deploy window or for any not-yet-migrated blob.
"""
from typing import List, Dict


def visited_cities(travel: dict) -> List[Dict]:
    """Return ``[{country, city, dates}]`` from canonical ``visitedCities`` or
    legacy ``odwiedzone_miasta`` ({kraj, miasto, daty})."""
    raw = travel.get("visitedCities")
    if isinstance(raw, list):
        return [
            {
                "country": c.get("country", ""),
                "city": c.get("city", ""),
                "dates": c.get("dates", []),
            }
            for c in raw
            if isinstance(c, dict)
        ]
    out: List[Dict] = []
    for m in travel.get("odwiedzone_miasta", []) or []:
        if isinstance(m, dict):
            out.append({
                "country": m.get("kraj", ""),
                "city": m.get("miasto", ""),
                "dates": m.get("daty", []),
            })
    return out


def provider_of(acc: dict) -> str:
    """Accommodation provider from canonical ``provider`` or legacy ``usługodawca``."""
    return acc.get("provider") or acc.get("usługodawca") or ""


def effective_checkin(acc: dict) -> str:
    """Real arrival time if recorded, else the booked ``checkIn``.

    ``checkIn``/``checkOut`` are the reservation (what was booked); ``actualCheckIn``/
    ``actualCheckOut`` are optional and record what really happened. Every place that
    treats an accommodation's check-in as "when the stay started" (timeline, nights/
    duration math, statistics, weather range) should read through this helper rather
    than ``acc.get("checkIn")`` directly, so a filled-in actual date takes over
    automatically without every call site re-implementing the fallback.
    """
    return acc.get("actualCheckIn") or acc.get("checkIn") or ""


def effective_checkout(acc: dict) -> str:
    """Real departure time if recorded, else the booked ``checkOut``. See `effective_checkin`."""
    return acc.get("actualCheckOut") or acc.get("checkOut") or ""
