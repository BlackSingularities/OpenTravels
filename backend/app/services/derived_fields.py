"""Server-computed fields — the user never fills these by hand.

Applied on every transport create/update so the stored record is always internally
consistent regardless of what the client sent:

- GPX ABSOLUTE RULE: when a record has ``gpxStats``, ``distance`` and the start/end
  coordinates are taken from the track, unconditionally overwriting manual values.
- ``timezone``: derived from coordinates (offline, via optional ``timezonefinder``).
- ``duration``: minutes between departure and arrival, timezone-aware when known.
- ``pricePln``: price converted to PLN by the transaction date.
- ``distance`` (no GPX): great-circle from coordinates, only when missing.
"""
from __future__ import annotations

import math
from datetime import datetime
from typing import Optional

from .currency_service import currency_service

# Optional heavy dependency — degrade gracefully when it is not installed so the
# app never depends on it being present.
try:  # pragma: no cover - import guard
    from timezonefinder import TimezoneFinder
    _TF = TimezoneFinder()
except Exception:  # pragma: no cover
    _TF = None


def _as_coord(v) -> Optional[list]:
    if isinstance(v, (list, tuple)) and len(v) >= 2:
        try:
            return [float(v[0]), float(v[1])]
        except (TypeError, ValueError):
            return None
    if isinstance(v, str):
        parts = v.split(",")
        if len(parts) >= 2:
            try:
                return [float(parts[0].strip()), float(parts[1].strip())]
            except ValueError:
                return None
    return None


def _tz_for(coord) -> Optional[str]:
    if not _TF or not coord:
        return None
    try:
        return _TF.timezone_at(lat=coord[0], lng=coord[1])
    except Exception:
        return None


def _haversine_km(a, b) -> Optional[float]:
    try:
        r = 6371.0
        p1, p2 = math.radians(a[0]), math.radians(b[0])
        dphi = math.radians(b[0] - a[0])
        dlam = math.radians(b[1] - a[1])
        h = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlam / 2) ** 2
        return round(2 * r * math.asin(min(1.0, math.sqrt(h))), 2)
    except Exception:
        return None


def _parse_dt(s) -> Optional[datetime]:
    if not s:
        return None
    txt = str(s).replace(" ", "T")[:19]
    for fmt in ("%Y-%m-%dT%H:%M:%S", "%Y-%m-%dT%H:%M"):
        try:
            return datetime.strptime(txt, fmt)
        except ValueError:
            continue
    return None


def _duration_minutes(dep, arr, dep_tz, arr_tz) -> Optional[int]:
    d = _parse_dt(dep)
    a = _parse_dt(arr)
    if not d or not a:
        return None
    try:
        from zoneinfo import ZoneInfo
        if dep_tz:
            d = d.replace(tzinfo=ZoneInfo(dep_tz))
        if arr_tz:
            a = a.replace(tzinfo=ZoneInfo(arr_tz))
    except Exception:
        pass
    try:
        mins = round((a - d).total_seconds() / 60)
    except TypeError:
        # one is tz-aware, the other naive — fall back to naive comparison
        mins = round((a.replace(tzinfo=None) - d.replace(tzinfo=None)).total_seconds() / 60)
    return mins if mins is not None and mins >= 0 else None


def _price_pln(price, currency, date) -> Optional[float]:
    try:
        amount = float(price)
    except (TypeError, ValueError):
        return None
    if amount <= 0:
        return None
    return currency_service.convert_to_pln(amount, currency or "PLN", (date or "")[:10] or None)


def _apply_gpx_rule(data: dict, set_from, set_to) -> None:
    """GPX ABSOLUTE RULE — track wins over manual distance + start/end coords."""
    stats = data.get("gpxStats")
    if not data.get("gpxUrl") or not isinstance(stats, dict):
        return
    if stats.get("distanceKm") is not None:
        data["distance"] = stats["distanceKm"]
    sc = _as_coord(stats.get("startCoord"))
    ec = _as_coord(stats.get("endCoord"))
    if sc:
        set_from(sc)
    if ec:
        set_to(ec)


def _has_gpx(data: dict) -> bool:
    return bool(data.get("gpxUrl")) and isinstance(data.get("gpxStats"), dict)


# ── per-kind entry points ─────────────────────────────────────────────────────

def compute_flight(data: dict) -> dict:
    frm = data.get("from") if isinstance(data.get("from"), dict) else {}
    to = data.get("to") if isinstance(data.get("to"), dict) else {}
    fc = _as_coord(frm.get("coordinates"))
    tc = _as_coord(to.get("coordinates"))
    if fc:
        frm["coordinates"] = fc
        tz = _tz_for(fc)
        if tz:
            frm["timezone"] = tz
    if tc:
        to["coordinates"] = tc
        tz = _tz_for(tc)
        if tz:
            to["timezone"] = tz
    data["from"], data["to"] = frm, to

    def set_from(c):
        frm["coordinates"] = c
    def set_to(c):
        to["coordinates"] = c
    _apply_gpx_rule(data, set_from, set_to)

    if not _has_gpx(data) and fc and tc and not data.get("distance"):
        dist = _haversine_km(fc, tc)
        if dist is not None:
            data["distance"] = dist

    dur = _duration_minutes(data.get("departureTime"), data.get("arrivalTime"),
                            frm.get("timezone"), to.get("timezone"))
    if dur is not None:
        data["duration"] = dur

    pln = _price_pln(data.get("price"), data.get("currency"), data.get("departureTime"))
    if pln is not None:
        data["pricePln"] = pln
    return data


def compute_car_trip(data: dict) -> dict:
    fc = _as_coord(data.get("fromCoordinates"))
    tc = _as_coord(data.get("toCoordinates"))
    if fc:
        data["fromCoordinates"] = fc
    if tc:
        data["toCoordinates"] = tc
    tz = _tz_for(fc)
    if tz:
        data["timezone"] = tz

    def set_from(c):
        data["fromCoordinates"] = c
    def set_to(c):
        data["toCoordinates"] = c
    _apply_gpx_rule(data, set_from, set_to)  # cars: distance from GPX only (times unreliable)

    if not _has_gpx(data) and fc and tc and not data.get("distance"):
        dist = _haversine_km(fc, tc)
        if dist is not None:
            data["distance"] = dist
    return data


def compute_other_transport(data: dict) -> dict:
    fc = _as_coord(data.get("fromCoordinates"))
    tc = _as_coord(data.get("toCoordinates"))
    if fc:
        data["fromCoordinates"] = fc
    if tc:
        data["toCoordinates"] = tc
    tz = _tz_for(fc)
    if tz:
        data["timezone"] = tz

    def set_from(c):
        data["fromCoordinates"] = c
    def set_to(c):
        data["toCoordinates"] = c
    _apply_gpx_rule(data, set_from, set_to)

    if not _has_gpx(data) and fc and tc and not data.get("distance"):
        dist = _haversine_km(fc, tc)
        if dist is not None:
            data["distance"] = dist

    dur = _duration_minutes(data.get("departureTime"), data.get("arrivalTime"),
                            data.get("timezone"), data.get("timezone"))
    if dur is not None:
        data["duration"] = dur

    pln = _price_pln(data.get("price"), data.get("currency"), data.get("departureTime"))
    if pln is not None:
        data["pricePln"] = pln
    return data


_KIND_DISPATCH = {
    "flights": compute_flight,
    "car_trips": compute_car_trip,
    "other_transports": compute_other_transport,
}


def compute_derived(kind: str, data: dict) -> dict:
    """Apply computed fields for a transport ``kind`` (table name). No-op otherwise."""
    fn = _KIND_DISPATCH.get(kind)
    return fn(data) if fn else data
