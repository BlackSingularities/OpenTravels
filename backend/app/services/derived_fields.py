"""Server-computed fields — the user (and the AI editor) never fill these by hand.

Applied on every transport/souvenir/timeline create/update so the stored record
is always internally consistent regardless of what the client sent:

- GPX ABSOLUTE RULE: when a record has ``gpxStats``, ``distance`` and the start/end
  coordinates are taken from the track, unconditionally overwriting manual values.
- ``timezone``: derived from coordinates (offline, via optional ``timezonefinder``).
- ``duration``: minutes between departure and arrival, timezone-aware when known.
- ``pricePln``: price converted to PLN by the transaction date, via the live
  exchange-rate service — never trusted from client input (the AI editor used
  to guess this number itself; it now always omits it).
- ``distance`` (no GPX): great-circle from coordinates, only when missing.
"""
from __future__ import annotations

import csv as _csv
import math
from datetime import datetime
from typing import Optional

from ..config import settings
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


def _to_float_or_zero(value) -> float:
    try:
        if value is None or value == "":
            return 0.0
        return float(value)
    except (TypeError, ValueError):
        return 0.0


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


def _track_from_csv(csv_file) -> list:
    """Parse a FlightRadar24 CSV export → list of [lat, lng]. Flight-only source."""
    if not csv_file:
        return []
    try:
        path = settings.data_path / str(csv_file).lstrip("./")
        if not path.exists():
            return []
        pts: list = []
        with open(path, encoding="utf-8") as f:
            for row in _csv.DictReader(f):
                pos = (row.get("Position") or "").strip().strip('"')
                if pos and "," in pos:
                    a, b = pos.split(",")[:2]
                    try:
                        pts.append([float(a), float(b)])
                    except ValueError:
                        pass
        return pts
    except Exception:
        return []


def _track_distance_km(points) -> Optional[float]:
    if not points or len(points) < 2:
        return None
    total = 0.0
    for i in range(len(points) - 1):
        seg = _haversine_km(points[i], points[i + 1])
        if seg:
            total += seg
    return round(total, 2) if total > 0 else None


# ── per-kind entry points ─────────────────────────────────────────────────────

def compute_flight(data: dict) -> dict:
    frm = data.get("from") if isinstance(data.get("from"), dict) else {}
    to = data.get("to") if isinstance(data.get("to"), dict) else {}
    fc = _as_coord(frm.get("coordinates"))
    tc = _as_coord(to.get("coordinates"))
    if fc:
        frm["coordinates"] = fc
    if tc:
        to["coordinates"] = tc
    data["from"], data["to"] = frm, to

    def set_from(c):
        frm["coordinates"] = c
    def set_to(c):
        to["coordinates"] = c

    # Track source for distance + endpoints, in priority order (flights only use
    # GPX and the FlightRadar24 CSV; both win over any manual value):
    if _has_gpx(data):
        _apply_gpx_rule(data, set_from, set_to)
    else:
        track = _track_from_csv(data.get("csvFile"))
        if len(track) >= 2:
            dist = _track_distance_km(track)
            if dist is not None:
                data["distance"] = dist
            set_from(track[0])
            set_to(track[-1])
        elif fc and tc and not data.get("distance"):
            # no track at all → great-circle estimate, only when distance is empty
            dist = _haversine_km(fc, tc)
            if dist is not None:
                data["distance"] = dist

    # timezone from the FINAL coordinates (a track may have replaced them)
    for node in (frm, to):
        c = _as_coord(node.get("coordinates"))
        if c:
            node["coordinates"] = c
            tz = _tz_for(c)
            if tz:
                node["timezone"] = tz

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

    # Car trips split cost into trip + fuel, each with its own currency —
    # unlike other transport kinds this was never computed here at all, so a
    # bad/AI-guessed pricePln could never self-correct on a later edit.
    trip_cost = _to_float_or_zero(data.get("tripCost") or data.get("rentalCost"))
    fuel_cost = _to_float_or_zero(data.get("fuelCost"))
    if trip_cost or fuel_cost:
        date = (data.get("date") or data.get("departureTime") or "")[:10] or None
        trip_currency = data.get("tripCurrency") or data.get("currency") or "PLN"
        fuel_currency = data.get("fuelCurrency") or "PLN"
        data["pricePln"] = round(
            currency_service.convert_to_pln(trip_cost, trip_currency, date)
            + currency_service.convert_to_pln(fuel_cost, fuel_currency, date),
            2,
        )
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


def compute_accommodation(data: dict) -> dict:
    """Accommodations aren't a flat transport table — called directly. Timezone
    from coordinates; coordinates normalized to [lat, lng]."""
    c = _as_coord(data.get("coordinates"))
    if c:
        data["coordinates"] = c
        tz = _tz_for(c)
        if tz:
            data["timezone"] = tz
    pln = _price_pln(data.get("price"), data.get("currency"), data.get("checkIn"))
    if pln is not None:
        data["pricePln"] = pln
    return data


def compute_souvenir(data: dict) -> dict:
    pln = _price_pln(data.get("price"), data.get("currency"), data.get("date"))
    if pln is not None:
        data["pricePln"] = pln
    return data


def compute_timeline_event(data: dict) -> dict:
    """Timeline (activity) entries aren't a flat table — called directly, like
    compute_accommodation."""
    pln = _price_pln(data.get("price"), data.get("currency"), data.get("date"))
    if pln is not None:
        data["pricePln"] = pln
    return data


_KIND_DISPATCH = {
    "flights": compute_flight,
    "car_trips": compute_car_trip,
    "other_transports": compute_other_transport,
    "souvenirs": compute_souvenir,
}


def compute_derived(kind: str, data: dict) -> dict:
    """Apply computed fields for a transport ``kind`` (table name). No-op otherwise."""
    fn = _KIND_DISPATCH.get(kind)
    return fn(data) if fn else data
