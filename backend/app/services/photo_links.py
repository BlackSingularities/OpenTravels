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
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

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


def _activity_span(item: dict) -> Tuple[Optional[datetime], Optional[datetime], Optional[str]]:
    """(start, end) in UTC and the zone of an activity or purchase. ``endTime``
    earlier than ``time`` means past midnight; ``duration`` (minutes) is the old way."""
    date, time = (item.get("date") or "")[:10], item.get("time") or ""
    tz = item.get("timezone") or _tz_for(_as_coord(item.get("coordinates")))
    if not date:
        return None, None, tz
    start = to_utc(_parse_naive(f"{date}T{time}" if time else f"{date}T12:00"), tz)
    end = None
    if start and time and item.get("endTime"):
        end = to_utc(_parse_naive(f"{date}T{item['endTime']}"), tz)
        if end and end < start:
            end += timedelta(days=1)
    if start and not end and _minutes(item.get("duration")):
        end = start + timedelta(minutes=_minutes(item.get("duration")))
    return start, end, tz


def stretch(item: dict, moment: datetime) -> Optional[Dict[str, str]]:
    """How an activity's hours change so that they cover the photo's moment:
    ``{"time": "HH:MM"}`` (earlier start) or ``{"endTime": "HH:MM"}`` (later
    end); None when it already covers it, is a purchase, has no hour, or the
    photo is from another day at that place. The moment is the one the server
    computed for the photo (``photo_moment``), read in the activity's zone."""
    if item.get("kind") != "activity" or not item.get("time") or not item.get("date"):
        return None
    start, end, tz = _activity_span(item)
    if not start:
        return None
    end = end or start
    if start <= moment <= end:
        return None
    local = _local_label(moment, tz)
    if local[:10] != (item.get("date") or "")[:10]:
        return None
    if moment < start:
        out = {"time": local[11:16]}
        if not item.get("endTime"):
            out["endTime"] = _local_label(end, tz)[11:16]
        return out
    # round the end up to the next minute so the photo's seconds are inside
    up = moment + timedelta(seconds=59)
    return {"endTime": _local_label(up, tz)[11:16]}


def candidates(ds, photo: Dict[str, Any], everything: bool = False) -> List[Dict[str, Any]]:
    """Records of the photo's trip close to its moment, the best first: a leg
    in progress, then everything else by distance in time. ``everything`` also
    returns the trip's other records (``near: False``) for a search by name."""
    moment, day_only, _ = photo_moment(photo)
    if moment is None and not everything:
        return []
    travel_id = photo.get("travelId")
    out: List[Dict[str, Any]] = []

    def same_trip(rec: dict) -> bool:
        return not travel_id or rec.get("travelId") == travel_id

    def add(kind: str, rec: dict, title: str, detail: str, start, end, tz, extra: Optional[dict] = None):
        if start is None:
            return
        if moment is None:
            near, in_progress, delta = False, False, None
        else:
            in_progress = bool(end and start <= moment <= end)
            ref = start if not end or moment < start else (end if moment > end else moment)
            delta = 0 if in_progress else round((ref - moment).total_seconds() / 60)
            near = in_progress or abs(ref - moment) <= WINDOW
        if not near and not everything:
            return
        out.append({
            "kind": kind,
            "id": rec.get("id"),
            "title": title,
            "detail": detail,
            "at": _local_label(start, tz),
            "until": _local_label(end, tz)[11:] if end else None,
            "inProgress": in_progress,
            "deltaMinutes": delta,
            "near": near,
            **(extra or {}),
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
        start, end, tz = _activity_span(item)
        title = item.get("name") or item.get("description") or ""
        detail = " · ".join(x for x in (item.get("location") or item.get("shop") or item.get("address"),) if x)
        if not time:
            # only the day is known: offer it for any photo of that day
            near = bool(start and moment is not None and _local_label(moment, tz)[:10] == date)
            if near or everything:
                out.append({"kind": kind, "id": item.get("id"), "title": title, "detail": detail, "at": date,
                            "until": None, "inProgress": False, "deltaMinutes": None, "near": near})
            continue
        grow = stretch(item, moment) if moment is not None else None
        add(kind, item, title, detail, start, end, tz, {"stretch": grow} if grow else None)

    out.sort(key=lambda c: (not c["near"], not c["inProgress"],
                            abs(c["deltaMinutes"]) if c["deltaMinutes"] is not None else 10 ** 6, c["at"]))
    return out


def _hm(raw: Any) -> str:
    raw = str(raw or "")
    return raw[11:16] if len(raw) >= 16 else ""


def describe(ds, refs: List[Dict[str, str]]) -> List[Dict[str, Any]]:
    """The records a photo is tied to, read from the data service (signed media,
    ``travelName``), with a title and their own local times — what the photo
    viewer shows and what the record's detail modal opens."""
    pools = {
        "flight": ds.flights, "transport": ds.other_transports, "carTrip": ds.car_trips,
        "activity": ds.expense_items, "purchase": ds.expense_items,
    }
    names = {t.get("id"): t.get("name") for t in ds.travels}
    out: List[Dict[str, Any]] = []
    for ref in refs:
        rec = next((r for r in pools.get(ref["kind"], []) if r.get("id") == ref["id"]), None)
        if not rec:
            continue
        kind = ref["kind"]
        if kind == "flight":
            fr, to = rec.get("from") or {}, rec.get("to") or {}
            title = f"{fr.get('airport') or fr.get('city') or '?'} → {to.get('airport') or to.get('city') or '?'}"
            detail = " · ".join(x for x in (rec.get("flightNumber"), rec.get("airline")) if x)
            at, until = rec.get("departureTime") or "", _hm(rec.get("arrivalTime"))
            record = {**rec, "type": "flight"}
        elif kind in ("transport", "carTrip"):
            title = f"{rec.get('from') or '?'} → {rec.get('to') or '?'}"
            detail = rec.get("operator") or ""
            at, until = rec.get("departureTime") or "", _hm(rec.get("arrivalTime"))
            record = {**rec, "type": "car"} if kind == "carTrip" else rec
        else:
            title = rec.get("name") or rec.get("description") or ""
            detail = rec.get("location") or rec.get("shop") or rec.get("address") or ""
            date, time = (rec.get("date") or "")[:10], rec.get("time") or ""
            at = f"{date}T{time[:5]}" if time and date else date
            until = (rec.get("endTime") or "")[:5] if time else ""
            record = {**rec, "kind": kind}
        out.append({
            "kind": kind, "id": ref["id"], "title": title, "detail": detail,
            "at": str(at)[:16].replace(" ", "T"), "until": until or None,
            "travelId": rec.get("travelId"), "travelName": names.get(rec.get("travelId")),
            "record": record,
        })
    return out


def load_photo(user_id: int, ds, photo_id: str) -> Optional[Dict[str, Any]]:
    """An upload (from the data service) or a NAS item, as the hints read it."""
    if photo_id.startswith("lib:"):
        from . import library_service as lib
        photo = lib.get_item(user_id, photo_id)
        if photo:
            photo.pop("path", None)
            photo.pop("mtime", None)
        return photo
    return next(({**p, "source": "upload"} for p in ds.photos if p.get("id") == photo_id), None)


def stretch_to_photo(user_id: int, ds, photo: Dict[str, Any], record_id: str) -> Optional[Dict[str, str]]:
    """After linking: widen the activity's hours to the photo's moment. Returns
    what changed (or None)."""
    moment, day_only, _ = photo_moment(photo)
    if moment is None or day_only:
        return None
    item = next((i for i in ds.expense_items if i.get("id") == record_id), None)
    if not item:
        return None
    grow = stretch(item, moment)
    if grow:
        editor_service._update_flat_record("expenses", user_id, record_id, grow)
    return grow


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
