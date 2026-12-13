"""A photo tied to the record it was taken at — an activity, a purchase, or a
flight / ride / car trip in progress at that moment.

The link lives on the record itself, in its ``photos`` list of photo ids
(uploads and NAS ``lib:`` items alike), the same list activities already
use, so every place that shows a record's photos shows a linked one too.
A photo belongs to at most one record: linking it again moves it.

Candidates are read with the same clock rule as the location hints
(``photo_location_hints``): the photo's moment in UTC against each record's
local time in its own zone.
"""
from __future__ import annotations

import json
from datetime import timedelta
from typing import Any, Dict, List, Optional

from ..database import db
from .derived_fields import _as_coord, _tz_for
from .photo_location_hints import _local_label, _minutes, _parse_naive, photo_moment, to_utc
from . import editor_service

# record kind (as the frontend names it) → flat table
TABLES: Dict[str, str] = {
    "flight": "flights",
    "carTrip": "car_trips",
    "transport": "other_transports",
    "activity": "expenses",
    "purchase": "expenses",
}
# records further than this from the photo are not offered
WINDOW = timedelta(hours=14)


def _photo_ids(rec: dict) -> List[str]:
    return [p for p in (rec.get("photos") or []) if isinstance(p, str)]


def linked(user_id: int, photo_id: str) -> List[Dict[str, str]]:
    """Every record whose ``photos`` list holds this photo."""
    needle = json.dumps(photo_id)
    out: List[Dict[str, str]] = []
    with db() as conn:
        for table in dict.fromkeys(TABLES.values()):
            rows = conn.execute(
                f"SELECT id, data FROM {table} WHERE user_id = ? AND instr(data, ?) > 0",
                (user_id, needle),
            ).fetchall()
            for rid, raw in rows:
                rec = json.loads(raw)
                if photo_id in _photo_ids(rec):
                    out.append({"kind": _kind(table, rec), "id": rid})
    return out


def _kind(table: str, rec: dict) -> str:
    if table == "expenses":
        return "activity" if rec.get("kind") == "activity" else "purchase"
    return {"flights": "flight", "car_trips": "carTrip", "other_transports": "transport"}[table]


def candidates(ds, photo: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Records of the photo's trip close to its moment, the best first: a leg
    in progress, then everything else by distance in time."""
    moment, day_only, _ = photo_moment(photo)
    if moment is None:
        return []
    travel_id = photo.get("travelId")
    out: List[Dict[str, Any]] = []

    def same_trip(rec: dict) -> bool:
        return not travel_id or rec.get("travelId") == travel_id

    def add(kind: str, rec: dict, title: str, detail: str, start, end, tz):
        if start is None:
            return
        in_progress = bool(end and start <= moment <= end)
        ref = start if not end or moment < start else (end if moment > end else moment)
        delta = round((ref - moment).total_seconds() / 60)
        if not in_progress and abs(ref - moment) > WINDOW:
            return
        out.append({
            "kind": kind,
            "id": rec.get("id"),
            "title": title,
            "detail": detail,
            "at": _local_label(start, tz),
            "until": _local_label(end, tz)[11:] if end else None,
            "inProgress": in_progress,
            "deltaMinutes": 0 if in_progress else delta,
        })

    for f in ds.flights:
        if not same_trip(f):
            continue
        fr, to = f.get("from") or {}, f.get("to") or {}
        ftz = fr.get("timezone") or _tz_for(_as_coord(fr.get("coordinates")))
        ttz = to.get("timezone") or _tz_for(_as_coord(to.get("coordinates"))) or ftz
        dep = to_utc(_parse_naive(f.get("departureTime")), ftz)
        arr = to_utc(_parse_naive(f.get("arrivalTime")), ttz)
        if dep and not arr and _minutes(f.get("duration")):
            arr = dep + timedelta(minutes=_minutes(f.get("duration")))
        title = f"{fr.get('airport') or fr.get('city') or '?'} → {to.get('airport') or to.get('city') or '?'}"
        add("flight", f, title, f.get("flightNumber") or f.get("airline") or "", dep, arr, ftz)

    for kind, items in (("transport", ds.other_transports), ("carTrip", ds.car_trips)):
        for r in items:
            if not same_trip(r):
                continue
            ftz = r.get("fromTimezone") or r.get("timezone") or _tz_for(_as_coord(r.get("fromCoordinates")))
            ttz = r.get("toTimezone") or r.get("timezone") or _tz_for(_as_coord(r.get("toCoordinates"))) or ftz
            dep = to_utc(_parse_naive(r.get("departureTime")), ftz)
            arr = to_utc(_parse_naive(r.get("arrivalTime")), ttz)
            if dep and not arr and _minutes(r.get("duration")):
                arr = dep + timedelta(minutes=_minutes(r.get("duration")))
            title = f"{r.get('from') or '?'} → {r.get('to') or '?'}"
            add(kind, r, title, r.get("operator") or r.get("type") or "", dep, arr, ftz)

    for item in ds.expense_items:
        if not same_trip(item):
            continue
        kind = "activity" if item.get("kind") == "activity" else "purchase"
        date, time = (item.get("date") or "")[:10], item.get("time") or ""
        if not date:
            continue
        tz = item.get("timezone") or _tz_for(_as_coord(item.get("coordinates")))
        local = _parse_naive(f"{date}T{time}" if time else f"{date}T12:00")
        start = to_utc(local, tz)
        mins = _minutes(item.get("duration"))
        end = start + timedelta(minutes=mins) if start and mins else None
        detail = " · ".join(x for x in (item.get("location") or item.get("shop") or item.get("address"),) if x)
        if not time:
            # only the day is known: offer it for any photo of that day
            if start and (_local_label(moment, tz)[:10] == date):
                out.append({"kind": kind, "id": item.get("id"), "title": item.get("name") or item.get("description") or "",
                            "detail": detail, "at": date, "until": None, "inProgress": False, "deltaMinutes": None})
            continue
        add(kind, item, item.get("name") or item.get("description") or "", detail, start, end, tz)

    out.sort(key=lambda c: (not c["inProgress"], abs(c["deltaMinutes"]) if c["deltaMinutes"] is not None else 10 ** 6))
    return out


def link(user_id: int, photo_id: str, kind: Optional[str], record_id: Optional[str]) -> bool:
    """Tie the photo to one record (``kind`` None: to none). Returns False when
    the target record does not exist."""
    target_table = TABLES.get(kind or "")
    if kind and not target_table:
        raise ValueError(kind)
    if target_table:
        with db() as conn:
            row = conn.execute(f"SELECT data FROM {target_table} WHERE id = ? AND user_id = ?",
                               (record_id, user_id)).fetchone()
        if not row:
            return False
        target_photos = _photo_ids(json.loads(row[0]))
    for cur in linked(user_id, photo_id):
        if target_table and cur["id"] == record_id and TABLES[cur["kind"]] == target_table:
            continue
        table = TABLES[cur["kind"]]
        with db() as conn:
            raw = conn.execute(f"SELECT data FROM {table} WHERE id = ? AND user_id = ?", (cur["id"], user_id)).fetchone()
        if raw:
            rest = [p for p in _photo_ids(json.loads(raw[0])) if p != photo_id]
            editor_service._update_flat_record(table, user_id, cur["id"], {"photos": rest})
    if target_table and photo_id not in target_photos:
        editor_service._update_flat_record(target_table, user_id, record_id, {"photos": [*target_photos, photo_id]})
    return True
