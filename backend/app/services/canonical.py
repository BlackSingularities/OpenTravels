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
