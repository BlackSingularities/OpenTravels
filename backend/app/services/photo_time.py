"""When was a photo really taken? — one UTC moment for every photo, for chronological order.

Clock rule (the user's cameras):
- a dedicated camera (DSLR / mirrorless / compact — anything that is not a phone) keeps
  Polish time all year and is never re-set abroad → its EXIF wall time is Europe/Warsaw;
  that covers uploads with such a camera and the whole NAS library — whose items the API
  already returns as wall time at the place (`date` + `timezone`, Polish original in
  `datePl`, see library_service.match_travels);
- a phone follows the local zone → its wall time is local at the place: the photo's stored
  `timezone`, else the zone of its coordinates, else Polish time.

`takenUtc` (ISO, Z) is added to every photo the API returns; views sort by it, so frames
from a camera and a phone of the same evening interleave correctly.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, Iterable, List, Optional, Tuple
from zoneinfo import ZoneInfo

from ..instance import home_timezone

# makes/models that are phones (camera field holds "Make Model" or just a model name)
_PHONE_HINTS = (
    "iphone", "apple", "samsung", "galaxy", "pixel", "google", "xiaomi", "redmi", "poco", "huawei", "honor",
    "oneplus", "oppo", "vivo", "realme", "motorola", "moto ", "nokia", "sony xperia", "xperia", "lg-", "lg ",
    "asus", "zenfone", "nothing phone", "fairphone", "tecno", "infinix", "zte", "meizu", "blackview", "cat s",
    "sm-", "phone", "smartphone",
)


def is_phone(camera: Optional[str]) -> bool:
    c = (camera or "").strip().lower()
    return bool(c) and any(h in c for h in _PHONE_HINTS)


def _zone(name: Optional[str]) -> ZoneInfo:
    try:
        return ZoneInfo(name) if name else ZoneInfo(home_timezone())
    except Exception:
        return ZoneInfo(home_timezone())


def _parse(raw: str) -> Optional[datetime]:
    s = raw.strip().replace(" ", "T")
    for fmt, n in (("%Y-%m-%dT%H:%M:%S", 19), ("%Y-%m-%dT%H:%M", 16), ("%Y-%m-%d", 10)):
        try:
            return datetime.strptime(s[:n], fmt)
        except ValueError:
            continue
    return None


def wall_time(photo: Dict[str, Any]) -> Tuple[Optional[datetime], bool]:
    """(naive wall-clock datetime, day_only) as recorded by the device."""
    date = str(photo.get("date") or "")
    time = str(photo.get("time") or "")
    if time and len(date) >= 10:
        raw = f"{date[:10]}T{time}"
    else:
        raw = date
    dt = _parse(raw) if raw else None
    if dt is None:
        return None, True
    day_only = len(raw) <= 10 or (photo.get("source") == "library" and (photo.get("dateSource") or "") in ("folder", "month", "filename", "path", "mtime"))
    if len(raw) <= 10:
        dt = dt.replace(hour=12)  # the middle of its day keeps day-only frames in their day
    return dt, day_only


def clock_zone(photo: Dict[str, Any]) -> str:
    """Zone the device's clock was in when it took the photo."""
    if photo.get("source") == "library":
        # NAS items come as wall time at the place with its zone (Polish when unknown)
        return str(photo.get("timezone") or home_timezone())
    if photo.get("clockZone"):
        # an upload whose time was already moved to the place (camera_time_at_place)
        return str(photo["clockZone"])
    if not is_phone(photo.get("camera")):
        return home_timezone()
    if photo.get("timezone"):
        return str(photo["timezone"])
    from .derived_fields import _as_coord, _tz_for
    c = _as_coord(photo.get("coordinates"))
    return (_tz_for(c) if c else None) or home_timezone()


def taken_utc(photo: Dict[str, Any]) -> Optional[datetime]:
    wall, _ = wall_time(photo)
    if wall is None:
        return None
    return wall.replace(tzinfo=_zone(clock_zone(photo))).astimezone(timezone.utc)


def stamp(photos: Iterable[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Adds `takenUtc` to each photo (in place) and returns them as a list."""
    out = []
    for p in photos:
        t = taken_utc(p)
        p["takenUtc"] = t.strftime("%Y-%m-%dT%H:%M:%SZ") if t else None
        out.append(p)
    return out


def chronological(photos: Iterable[Dict[str, Any]], newest_first: bool = False) -> List[Dict[str, Any]]:
    """Stamped and sorted by the real moment; undated photos last."""
    items = stamp(photos)
    dated = sorted((p for p in items if p["takenUtc"]), key=lambda p: (p["takenUtc"], str(p.get("filename") or "")), reverse=newest_first)
    return dated + [p for p in items if not p["takenUtc"]]
