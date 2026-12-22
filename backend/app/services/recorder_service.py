"""GPS recorder ("Rejestrator") — turns a day-long phone log into travel records.

Flow
----
1. The Android app creates a recording (client-chosen id, so it works offline),
   streams fixes in batches (``add_points``), attaches photos and voice-note
   transcripts taken on the way.
2. Any window of the log can be replaced by a better track — a GPX from a
   watch/bike computer, or a FlightRadar24 / generic CSV for a flight when the
   phone was in airplane mode (``import_track``).
3. ``analyze`` segments the log (recorder_segmentation), names the places,
   matches every segment against what the travel already has (no duplicates —
   an existing hotel gets its real check-in/out, an existing flight gets the
   track), attaches photos and notes, optionally lets the recorder AI model
   refine modes/names and turn voice notes into entries, and stores the result
   as a **draft**. Nothing is written to the travel yet.
4. The user reviews/edits the draft (web or phone) and ``apply`` creates or
   updates only the accepted items through editor_service, so every write path
   gets the same sanitising, merge-preserve and derived-field rules.
"""
from __future__ import annotations

import csv
import io
import json
import logging
import re
import uuid
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Any, Optional

from ..database import db
from . import editor_service
from .data_service import DataService
from .recorder_segmentation import (
    haversine_m,
    nearest_point,
    points_between,
    segment_track,
    timezone_for,
    to_local,
)

log = logging.getLogger(__name__)

_ID_RE = re.compile(r"^[A-Za-z0-9_-]{6,64}$")
MAX_BATCH = 5000
MAX_GEOCODE_LOOKUPS = 30

ACTIVITY_CATEGORIES = ["Muzeum", "Restauracja", "Atrakcja", "Sport", "Natura", "Kultura", "Wycieczka", "Inne"]
PURCHASE_CATEGORIES = [
    "Wiza", "Magnesy", "Pocztówki", "Figurki", "Tkaniny", "Jedzenie", "Akcesoria",
    "Pluszak", "Sztuka", "Koszulka", "Brelok", "Alkohol", "Biżuteria", "Inne",
]
OTHER_TRANSPORT_TYPES = [
    "train", "bus", "ferry", "metro", "tram", "taxi", "walk", "bicycle", "scooter", "cable_car", "tuk-tuk", "mixed", "other",
]
MODE_LABELS = {
    "flight": "Lot", "car": "Samochód", "train": "Pociąg", "bus": "Autobus", "ferry": "Prom",
    "metro": "Metro", "tram": "Tramwaj", "taxi": "Taksówka", "walk": "Pieszo", "bicycle": "Rower",
    "scooter": "Skuter", "cable_car": "Kolejka", "tuk-tuk": "Tuk-tuk", "mixed": "Trasa mieszana", "other": "Inne",
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


# ── storage ─────────────────────────────────────────────────────────────────

def _load(conn, user_id: int, rec_id: str) -> Optional[dict]:
    row = conn.execute("SELECT data, travel_id FROM recordings WHERE id=? AND user_id=?", (rec_id, user_id)).fetchone()
    if not row:
        return None
    data = json.loads(row["data"])
    data["id"] = rec_id
    if row["travel_id"] and not data.get("travelId"):
        data["travelId"] = row["travel_id"]
    return data


def _save(conn, user_id: int, rec: dict) -> None:
    rec["updatedAt"] = _now_iso()
    conn.execute(
        "UPDATE recordings SET data=?, travel_id=? WHERE id=? AND user_id=?",
        (json.dumps(rec, ensure_ascii=False), rec.get("travelId") or None, rec["id"], user_id),
    )


def _stats(conn, user_id: int, rec_id: str) -> dict:
    row = conn.execute(
        "SELECT COUNT(*) AS n, MIN(t) AS t0, MAX(t) AS t1 FROM recording_points WHERE user_id=? AND recording_id=?",
        (user_id, rec_id),
    ).fetchone()
    last = conn.execute(
        "SELECT lat, lon, t FROM recording_points WHERE user_id=? AND recording_id=? ORDER BY t DESC LIMIT 1",
        (user_id, rec_id),
    ).fetchone()
    return {
        "pointCount": row["n"] or 0,
        "firstAt": row["t0"],
        "lastAt": row["t1"],
        "lastPoint": [last["lat"], last["lon"]] if last else None,
    }


def _draft_photos(user_id: int, draft: dict, extra_ids: list[str]) -> dict:
    """{photoId: {thumb, image, date}} with freshly signed URLs for the review screen."""
    from .data_service import _rewrite_photo

    ids: list[str] = list(extra_ids)
    for it in draft.get("items") or []:
        ids.extend(it.get("photoIds") or [])
    ids.extend(g["photoId"] for g in draft.get("geotags") or [])
    ids = list(dict.fromkeys(ids))[:400]
    out = {}
    for ph in _load_photos(user_id, ids):
        ph = _rewrite_photo(ph)
        out[ph["id"]] = {"thumb": ph.get("thumbnailPath"), "image": ph.get("imagePath"), "date": ph.get("date")}
    return out


def _public(rec: dict, stats: Optional[dict] = None, full: bool = True, user_id: Optional[int] = None) -> dict:
    out = {k: v for k, v in rec.items() if full or k not in ("draft", "notes")}
    if full and user_id is not None:
        out["photos"] = _draft_photos(user_id, rec.get("draft") or {}, rec.get("photoIds") or [])
    if not full:
        draft = rec.get("draft") or {}
        out["noteCount"] = len(rec.get("notes") or [])
        out["draftSummary"] = draft.get("summary")
        out["draftGeneratedAt"] = draft.get("generatedAt")
    if stats is not None:
        out["stats"] = stats
    return out


def list_recordings(user_id: int) -> list[dict]:
    with db() as conn:
        rows = conn.execute("SELECT id FROM recordings WHERE user_id=?", (user_id,)).fetchall()
        out = []
        for r in rows:
            rec = _load(conn, user_id, r["id"])
            if rec:
                out.append(_public(rec, _stats(conn, user_id, r["id"]), full=False))
    out.sort(key=lambda r: r.get("startedAt") or r.get("createdAt") or "", reverse=True)
    return out


def _waiting(draft: dict) -> int:
    """Proposals of a draft that saving would still write (ticked, not saved yet)."""
    items = sum(
        1 for it in draft.get("items") or []
        if not it.get("applied") and it.get("accepted")
        and (it.get("proposal") or (it.get("match") or {}).get("action") not in (None, "link"))
    )
    extras = sum(1 for x in draft.get("extras") or [] if not x.get("applied") and x.get("accepted"))
    return items + extras


def review_queue(user_id: int) -> list[dict]:
    """Recordings that wait for the user, for the shared inbox: stopped but not analysed
    yet, or analysed with proposals not saved. Live and saved ones stay out."""
    out = []
    with db() as conn:
        travels = {r["id"] for r in conn.execute("SELECT id FROM travels WHERE user_id=?", (user_id,))}
        for row in conn.execute("SELECT id FROM recordings WHERE user_id=?", (user_id,)).fetchall():
            rec = _load(conn, user_id, row["id"])
            if not rec or rec.get("status") not in ("stopped", "analyzed"):
                continue
            draft = rec.get("draft") or {}
            waiting = _waiting(draft) if draft else 0
            if draft and not waiting:
                continue
            stats = _stats(conn, user_id, row["id"])
            if not draft and stats["pointCount"] < 2:
                continue
            summary = draft.get("summary") or {}
            out.append({
                "id": rec["id"],
                "name": rec.get("name"),
                "travelId": rec.get("travelId") if rec.get("travelId") in travels else None,
                "status": "analyzed" if draft else "stopped",
                "firstAt": stats["firstAt"],
                "lastAt": stats["lastAt"],
                "pointCount": stats["pointCount"],
                "waiting": waiting,
                "byEntity": summary.get("byEntity") or {},
                "updates": summary.get("updates") or 0,
                "distanceKm": summary.get("distanceKm"),
                "noteCount": len(rec.get("notes") or []),
                "usedAi": bool(draft.get("usedAi")),
                "generatedAt": draft.get("generatedAt"),
            })
    out.sort(key=lambda r: r.get("firstAt") or 0, reverse=True)
    return out


def get_recording(user_id: int, rec_id: str) -> Optional[dict]:
    with db() as conn:
        rec = _load(conn, user_id, rec_id)
        if not rec:
            return None
        stats = _stats(conn, user_id, rec_id)
    return _public(rec, stats, user_id=user_id)


def create_recording(user_id: int, body: dict) -> dict:
    """Idempotent on a client-supplied id — the phone may retry a create it made offline."""
    rec_id = str(body.get("id") or "").strip() or uuid.uuid4().hex
    if not _ID_RE.match(rec_id):
        raise ValueError("Niepoprawny identyfikator rejestracji")
    with db() as conn:
        existing = _load(conn, user_id, rec_id)
        if existing:
            return _public(existing, _stats(conn, user_id, rec_id))
        travel_id = body.get("travelId") or None
        if travel_id and not conn.execute("SELECT 1 FROM travels WHERE id=? AND user_id=?", (travel_id, user_id)).fetchone():
            travel_id = None
        rec = {
            "id": rec_id,
            "name": (body.get("name") or "").strip() or None,
            "travelId": travel_id,
            "status": body.get("status") if body.get("status") in ("recording", "stopped") else "recording",
            "startedAt": body.get("startedAt") or _now_iso(),
            "endedAt": body.get("endedAt"),
            "device": body.get("device"),
            "mode": body.get("mode"),
            "notes": [],
            "photoIds": [],
            "imports": [],
            "createdAt": _now_iso(),
        }
        conn.execute(
            "INSERT INTO recordings (id, user_id, travel_id, data) VALUES (?, ?, ?, ?)",
            (rec_id, user_id, travel_id, json.dumps(rec, ensure_ascii=False)),
        )
        return _public(rec, _stats(conn, user_id, rec_id))


_PATCHABLE = ("name", "travelId", "status", "endedAt", "mode")


def update_recording(user_id: int, rec_id: str, patch: dict) -> Optional[dict]:
    with db() as conn:
        rec = _load(conn, user_id, rec_id)
        if not rec:
            return None
        before = rec.get("travelId")
        for key in _PATCHABLE:
            if key in patch:
                rec[key] = patch[key] or None
        if "travelId" in patch:  # a person's choice, also "no trip", is not overruled by dates
            rec["travelManual"] = True
            rec.pop("travelAuto", None)
        if rec.get("status") not in ("recording", "stopped", "analyzed", "applied"):
            rec["status"] = "stopped"
        if rec.get("travelId") and not conn.execute(
            "SELECT 1 FROM travels WHERE id=? AND user_id=?", (rec["travelId"], user_id)
        ).fetchone():
            rec["travelId"] = None
        moved = rec.get("travelId") != before
        _save(conn, user_id, rec)
    if moved and rec.get("draft"):
        _rematch(user_id, rec)
        with db() as conn:
            _save(conn, user_id, rec)
    with db() as conn:
        return _public(rec, _stats(conn, user_id, rec_id))


def delete_recording(user_id: int, rec_id: str) -> bool:
    """Deletes the log and draft. Records already applied to a travel stay."""
    with db() as conn:
        conn.execute("DELETE FROM recording_points WHERE user_id=? AND recording_id=?", (user_id, rec_id))
        cur = conn.execute("DELETE FROM recordings WHERE id=? AND user_id=?", (rec_id, user_id))
    return cur.rowcount > 0


# ── points ──────────────────────────────────────────────────────────────────

def _norm_t(raw: Any) -> Optional[float]:
    try:
        t = float(raw)
    except (TypeError, ValueError):
        return None
    if t > 1e11:  # milliseconds
        t /= 1000.0
    return t if t > 0 else None


def _opt_float(v: Any) -> Optional[float]:
    try:
        f = float(v)
        return f if f == f and abs(f) != float("inf") else None
    except (TypeError, ValueError):
        return None


def add_points(user_id: int, rec_id: str, points: list[dict], src: str = "device") -> dict:
    if len(points) > MAX_BATCH:
        raise ValueError(f"Za dużo punktów w jednej paczce (max {MAX_BATCH})")
    with db() as conn:
        return _insert_points(conn, user_id, rec_id, points, src)


def _insert_points(conn, user_id: int, rec_id: str, points: list[dict], src: str) -> dict:
    """No limit of their number: an imported file of a whole day has tens of thousands."""
    rows = []
    for p in points:
        t = _norm_t(p.get("t"))
        lat, lon = _opt_float(p.get("lat")), _opt_float(p.get("lon"))
        if t is None or lat is None or lon is None or not (-90 <= lat <= 90 and -180 <= lon <= 180):
            continue
        off = p.get("o")
        rows.append((
            user_id, rec_id, round(t, 3), lat, lon,
            _opt_float(p.get("acc")), _opt_float(p.get("alt")), _opt_float(p.get("spd")),
            int(off) if isinstance(off, (int, float)) else None, src,
        ))
    if not conn.execute("SELECT 1 FROM recordings WHERE id=? AND user_id=?", (rec_id, user_id)).fetchone():
        raise LookupError("Nie znaleziono rejestracji")
    before = conn.total_changes
    conn.executemany(
        "INSERT OR IGNORE INTO recording_points (user_id, recording_id, t, lat, lon, acc, alt, spd, tz_offset, src)"
        " VALUES (?,?,?,?,?,?,?,?,?,?)",
        rows,
    )
    inserted = conn.total_changes - before
    return {"received": len(points), "accepted": len(rows), "inserted": inserted, "stats": _stats(conn, user_id, rec_id)}


def load_points(user_id: int, rec_id: str) -> list[dict]:
    with db() as conn:
        rows = conn.execute(
            "SELECT t, lat, lon, acc, alt, spd, tz_offset, src FROM recording_points"
            " WHERE user_id=? AND recording_id=? ORDER BY t",
            (user_id, rec_id),
        ).fetchall()
    return [
        {"t": r["t"], "lat": r["lat"], "lon": r["lon"], "acc": r["acc"], "alt": r["alt"],
         "spd": r["spd"], "o": r["tz_offset"], "src": r["src"]}
        for r in rows
    ]


def track_preview(user_id: int, rec_id: str, max_points: int = 4000) -> list[list[float]]:
    """[[lat, lon, t, srcFlag], …] thinned for the map; srcFlag 0 = phone, 1 = imported."""
    pts = load_points(user_id, rec_id)
    if len(pts) > max_points:
        step = len(pts) / max_points
        keep = {int(i * step) for i in range(max_points)} | {len(pts) - 1}
        pts = [p for i, p in enumerate(pts) if i in keep]
    return [[round(p["lat"], 6), round(p["lon"], 6), round(p["t"]), 0 if p["src"] == "device" else 1] for p in pts]


# ── which trip a track belongs to ───────────────────────────────────────────

def _track_days(points: list[dict]) -> dict[str, int]:
    """{local day: fixes} of a track; about 200 fixes tell the days well enough."""
    step = max(1, len(points) // 200)
    days: dict[str, int] = {}
    for p in [*points[::step], points[-1]] if points else []:
        day = to_local(p["t"], timezone_for(p["lat"], p["lon"]), p.get("o")).strftime("%Y-%m-%d")
        days[day] = days.get(day, 0) + 1
    return days


def travel_for_points(user_id: int, points: list[dict]) -> Optional[str]:
    """The trip whose dates cover the track, by the day at the place. It has to cover
    most of the track; of several trips the one covering more wins, then the shorter one."""
    days = _track_days(points)
    total = sum(days.values())
    if not total:
        return None
    best, best_rank = None, None
    with db() as conn:
        rows = conn.execute("SELECT id, data FROM travels WHERE user_id=?", (user_id,)).fetchall()
    for row in rows:
        travel = json.loads(row["data"])
        start, end = _parse_local(travel.get("startDate")), _parse_local(travel.get("endDate") or travel.get("startDate"))
        if not start or not end:
            continue
        first, last = start.strftime("%Y-%m-%d"), end.strftime("%Y-%m-%d")
        covered = sum(n for day, n in days.items() if first <= day <= last)
        if covered * 2 <= total:
            continue
        rank = (covered, -(end - start).days, first)
        if best_rank is None or rank > best_rank:
            best, best_rank = row["id"], rank
    return best


def _assign_by_date(user_id: int, rec: dict, points: list[dict]) -> None:
    """Give a recording without a trip the one its dates point at, unless a person took it out of a trip."""
    if rec.get("travelId") or rec.get("travelManual"):
        return
    travel_id = travel_for_points(user_id, points)
    if travel_id:
        rec["travelId"], rec["travelAuto"] = travel_id, True


# ── imports (GPX / FR24 CSV / generic CSV) ──────────────────────────────────

def _parse_iso(s: str) -> Optional[float]:
    s = (s or "").strip()
    if not s:
        return None
    try:
        if s.replace(".", "", 1).isdigit():
            return _norm_t(s)
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.timestamp()
    except ValueError:
        return None


def parse_gpx_points(data: bytes) -> list[dict]:
    root = ET.fromstring(data)
    ns = root.tag.split("}")[0] + "}" if root.tag.startswith("{") else ""
    out = []
    for tag in ("trkpt", "rtept", "wpt"):
        for el in root.iter(f"{ns}{tag}"):
            try:
                lat, lon = float(el.get("lat")), float(el.get("lon"))
            except (TypeError, ValueError):
                continue
            t_el = el.find(f"{ns}time")
            e_el = el.find(f"{ns}ele")
            out.append({
                "t": _parse_iso(t_el.text) if t_el is not None and t_el.text else None,
                "lat": lat, "lon": lon,
                "alt": _opt_float(e_el.text) if e_el is not None else None,
            })
        if out:
            break
    return out


def parse_csv_points(data: bytes) -> list[dict]:
    """FlightRadar24 export (Timestamp, UTC, Position "lat,lon", Altitude ft, Speed kt)
    or any CSV with lat/lon(+time) columns."""
    text = data.decode("utf-8-sig", errors="replace")
    sample = text[:4096]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t")
    except csv.Error:
        dialect = csv.excel
    reader = csv.DictReader(io.StringIO(text), dialect=dialect)
    fields = {f.lower().strip(): f for f in (reader.fieldnames or [])}

    def col(*names):
        for n in names:
            if n in fields:
                return fields[n]
        return None

    pos_c = col("position")
    lat_c = col("lat", "latitude", "y")
    lon_c = col("lon", "lng", "long", "longitude", "x")
    time_c = col("timestamp", "time", "utc", "datetime", "date", "t")
    utc_c = col("utc")
    alt_c = col("altitude", "alt", "ele", "elevation")
    spd_c = col("speed", "spd")
    fr24 = bool(pos_c)
    out = []
    for row in reader:
        try:
            if pos_c:
                a, b = (row.get(pos_c) or "").strip('"').split(",")[:2]
                lat, lon = float(a), float(b)
            else:
                lat, lon = float(row.get(lat_c) or ""), float(row.get(lon_c) or "")
        except (ValueError, TypeError):
            continue
        t = _parse_iso(row.get(time_c) or "") if time_c else None
        if t is None and utc_c:
            t = _parse_iso(row.get(utc_c) or "")
        alt = _opt_float(row.get(alt_c)) if alt_c else None
        spd = _opt_float(row.get(spd_c)) if spd_c else None
        if fr24:
            alt = alt * 0.3048 if alt is not None else None      # feet → m
            spd = spd * 0.514444 if spd is not None else None    # knots → m/s
        out.append({"t": t, "lat": lat, "lon": lon, "alt": alt, "spd": spd})
    return out


def _spread_times(pts: list[dict], t0: float, t1: float) -> None:
    """No timestamps in the file: spread the given window along the path length."""
    if len(pts) < 2:
        for p in pts:
            p["t"] = t0
        return
    cum = [0.0]
    for i in range(1, len(pts)):
        cum.append(cum[-1] + haversine_m(pts[i - 1]["lat"], pts[i - 1]["lon"], pts[i]["lat"], pts[i]["lon"]))
    total = cum[-1] or 1.0
    for p, c in zip(pts, cum):
        p["t"] = t0 + (t1 - t0) * c / total


def import_track(
    user_id: int, rec_id: str, data: bytes, filename: str,
    start: Optional[str] = None, end: Optional[str] = None, replace: bool = True,
) -> dict:
    """Replace (or add to) the window the imported track covers with its points."""
    name = (filename or "").lower()
    try:
        if name.endswith(".gpx") or data.lstrip()[:5] in (b"<?xml", b"<gpx "):
            pts, src = parse_gpx_points(data), "gpx"
        else:
            pts, src = parse_csv_points(data), "csv"
    except ET.ParseError:
        raise ValueError("Nie udało się odczytać pliku GPX")
    if len(pts) < 2:
        raise ValueError("Plik nie zawiera punktów trasy")

    t_start, t_end = _parse_iso(start or ""), _parse_iso(end or "")
    timed = [p for p in pts if p["t"] is not None]
    if len(timed) < max(2, len(pts) // 2):
        if t_start is None or t_end is None or t_end <= t_start:
            raise ValueError("Plik nie ma znaczników czasu — podaj początek i koniec odcinka.")
        _spread_times(pts, t_start, t_end)
    else:
        pts = sorted(timed, key=lambda p: p["t"])
    t0, t1 = pts[0]["t"], pts[-1]["t"]
    matched = travel_for_points(user_id, pts)

    with db() as conn:
        rec = _load(conn, user_id, rec_id)
        if not rec:
            raise LookupError("Nie znaleziono rejestracji")
        removed = 0
        if replace:
            cur = conn.execute(
                "DELETE FROM recording_points WHERE user_id=? AND recording_id=? AND t BETWEEN ? AND ?",
                (user_id, rec_id, t0, t1),
            )
            removed = cur.rowcount
        rec.setdefault("imports", []).append({
            "filename": filename, "source": src, "from": t0, "to": t1,
            "points": len(pts), "replaced": removed, "at": _now_iso(),
        })
        if matched and not rec.get("travelId") and not rec.get("travelManual"):
            rec["travelId"], rec["travelAuto"] = matched, True
        _save(conn, user_id, rec)
        # the same transaction: the replaced fixes go only when the new ones are in
        result = _insert_points(conn, user_id, rec_id, pts, src)
    return {"source": src, "from": t0, "to": t1, "points": len(pts), "replaced": removed, "stats": result["stats"],
            "travelId": rec.get("travelId")}


# ── notes & photos ──────────────────────────────────────────────────────────

def add_note(user_id: int, rec_id: str, body: dict) -> dict:
    text = (body.get("text") or "").strip()
    if not text:
        raise ValueError("Pusta notatka")
    note = {
        "id": str(body.get("id") or uuid.uuid4().hex[:12])[:40],
        "t": _norm_t(body.get("t")) or datetime.now(timezone.utc).timestamp(),
        "lat": _opt_float(body.get("lat")),
        "lon": _opt_float(body.get("lon")),
        "text": text[:4000],
        "kind": body.get("kind") if body.get("kind") in ("voice", "text") else "voice",
    }
    with db() as conn:
        rec = _load(conn, user_id, rec_id)
        if not rec:
            raise LookupError("Nie znaleziono rejestracji")
        notes = [n for n in rec.get("notes") or [] if n.get("id") != note["id"]]
        notes.append(note)
        notes.sort(key=lambda n: n.get("t") or 0)
        rec["notes"] = notes
        _save(conn, user_id, rec)
    return note


def update_note(user_id: int, rec_id: str, note_id: str, text: Optional[str]) -> bool:
    with db() as conn:
        rec = _load(conn, user_id, rec_id)
        if not rec:
            return False
        notes = rec.get("notes") or []
        if text is None:
            rec["notes"] = [n for n in notes if n.get("id") != note_id]
        else:
            for n in notes:
                if n.get("id") == note_id:
                    n["text"] = text.strip()[:4000]
        _save(conn, user_id, rec)
    return True


def attach_photo(user_id: int, rec_id: str, photo_id: str) -> None:
    with db() as conn:
        rec = _load(conn, user_id, rec_id)
        if not rec:
            raise LookupError("Nie znaleziono rejestracji")
        ids = rec.get("photoIds") or []
        if photo_id not in ids:
            ids.append(photo_id)
        rec["photoIds"] = ids
        _save(conn, user_id, rec)


def recording_travel_id(user_id: int, rec_id: str) -> Optional[str]:
    with db() as conn:
        rec = _load(conn, user_id, rec_id)
    if rec is None:
        raise LookupError("Nie znaleziono rejestracji")
    return rec.get("travelId")


# ── analysis helpers ────────────────────────────────────────────────────────

def _parse_local(s: Any) -> Optional[datetime]:
    """Stored wall-clock strings: 'YYYY-MM-DD', 'YYYY-MM-DDTHH:MM[:SS]', 'YYYY-MM-DD HH:MM'."""
    if not s or not isinstance(s, str):
        return None
    s = s.strip().replace(" ", "T").replace("Z", "")
    s = re.sub(r"[+-]\d{2}:\d{2}$", "", s)
    for fmt in ("%Y-%m-%dT%H:%M:%S", "%Y-%m-%dT%H:%M", "%Y-%m-%d", "%Y:%m:%dT%H:%M:%S"):
        try:
            return datetime.strptime(s[:19] if "S" in fmt else s[:16] if "M" in fmt else s[:10], fmt)
        except ValueError:
            continue
    return None


def _coord(v) -> Optional[list[float]]:
    if isinstance(v, (list, tuple)) and len(v) >= 2:
        try:
            return [float(v[0]), float(v[1])]
        except (TypeError, ValueError):
            return None
    if isinstance(v, dict) and "lat" in v:
        try:
            return [float(v["lat"]), float(v.get("lng", v.get("lon")))]
        except (TypeError, ValueError):
            return None
    if isinstance(v, str) and "," in v:
        try:
            a, b = v.split(",")[:2]
            return [float(a), float(b)]
        except ValueError:
            return None
    return None


def _near(a, b, meters: float) -> bool:
    a, b = _coord(a), _coord(b)
    return bool(a and b and haversine_m(a[0], a[1], b[0], b[1]) <= meters)


def _dt(item: dict, key: str) -> Optional[datetime]:
    return _parse_local(item.get(key))


def _hhmm(local: str) -> str:
    return local[11:16] if local and len(local) >= 16 else ""


def _place_label(place: Optional[dict], fallback: str = "") -> str:
    if not place:
        return fallback
    return place.get("name") or place.get("address") or place.get("city") or fallback


def _city(place: Optional[dict]) -> Optional[str]:
    return (place or {}).get("city")


def _travel_context(user_id: int, travel_id: Optional[str]) -> dict:
    ds = DataService(user_id)
    if not travel_id:
        return {"travel": None, "accommodations": [], "flights": [], "carTrips": [], "others": [], "activities": [], "photos": []}
    travel = ds.get_travel_by_id(travel_id) or {}
    items = ds.get_expense_items_by_travel_id(travel_id)
    return {
        "travel": travel,
        "accommodations": travel.get("accommodation") or [],
        "flights": ds.get_flights_by_travel_id(travel_id),
        "carTrips": ds.get_car_trips_by_travel_id(travel_id),
        "others": ds.get_other_transports_by_travel_id(travel_id),
        "activities": [i for i in items if i.get("kind") != "purchase"],
        "photos": ds.get_photos_by_travel_id(travel_id),
    }


def _load_photos(user_id: int, ids: list[str]) -> list[dict]:
    if not ids:
        return []
    with db() as conn:
        qmarks = ",".join("?" * len(ids))
        rows = conn.execute(f"SELECT id, data FROM photos WHERE user_id=? AND id IN ({qmarks})", (user_id, *ids)).fetchall()
    out = []
    for r in rows:
        d = json.loads(r["data"])
        d["id"] = r["id"]
        out.append(d)
    return out


def _window_overlap(a0: datetime, a1: datetime, b0: datetime, b1: datetime) -> float:
    """Overlap of [b0,b1] with [a0,a1] as a share of the shorter window."""
    lo, hi = max(a0, b0), min(a1, b1)
    if hi <= lo:
        return 0.0
    shorter = min((a1 - a0).total_seconds(), (b1 - b0).total_seconds()) or 1.0
    return (hi - lo).total_seconds() / shorter


def _transport_window(kind: str, rec: dict) -> tuple[Optional[datetime], Optional[datetime]]:
    if kind == "carTrip":
        d0 = rec.get("date")
        d1 = rec.get("arrivalDate") or d0
        a = _parse_local(f"{d0}T{rec.get('departureTime')}") if d0 and rec.get("departureTime") else _parse_local(d0)
        b = _parse_local(f"{d1}T{rec.get('arrivalTime')}") if d1 and rec.get("arrivalTime") else None
        return a, b
    return _dt(rec, "departureTime"), _dt(rec, "arrivalTime")


def _record_title(kind: str, rec: dict) -> str:
    if kind == "flight":
        f, t = rec.get("from") or {}, rec.get("to") or {}
        return f"{f.get('airport') or f.get('city') or '?'} → {t.get('airport') or t.get('city') or '?'}" + (
            f" ({rec['flightNumber']})" if rec.get("flightNumber") else "")
    if kind in ("carTrip", "otherTransport"):
        return f"{rec.get('from') or '?'} → {rec.get('to') or '?'}"
    return rec.get("name") or "rekord"


# ── analysis ────────────────────────────────────────────────────────────────

def _make_items(segments: list[dict]) -> list[dict]:
    items = []
    for s in segments:
        item = {**s, "key": f"s{s['index']}", "accepted": False, "noteIds": [], "photoIds": []}
        items.append(item)
    # Group leads: the first stay of each group carries the accommodation proposal.
    seen: dict[str, dict] = {}
    for it in items:
        g = it.get("stayGroup")
        if it["kind"] != "stay" or not g:
            continue
        # Coming back to the same hotel after a gap of more than a day and a half
        # is a second booking, not one long stay.
        if g in seen and it["start"] - seen[g]["_lastEnd"] > 36 * 3600:
            del seen[g]
        if g not in seen:
            seen[g] = it
            it["_lastEnd"] = it["end"]
            it["groupLead"] = True
            it["groupStartLocal"] = it["startLocal"]
            it["groupEndLocal"] = it["endLocal"]
            it["groupNights"] = 1 if it.get("night") else 0
        else:
            lead = seen[g]
            it["groupLead"] = False
            it["groupLeadKey"] = lead["key"]
            lead["groupEndLocal"] = it["endLocal"]
            lead["_lastEnd"] = it["end"]
            lead["groupNights"] = lead.get("groupNights", 0) + (1 if it.get("night") else 0)
    for it in items:
        it.pop("_lastEnd", None)
    return items


def _name_places(items: list[dict], use_network: bool = True) -> None:
    """Reverse-geocode stays/visits (by importance) and fill move endpoints from neighbours."""
    from .geocoding_service import geocoding_service

    wanted = [it for it in items if it["kind"] == "stay" and it.get("groupLead") and not it.get("match")]
    wanted += sorted((it for it in items if it["kind"] == "visit" and not it.get("match")),
                     key=lambda it: -it.get("durationMin", 0))
    looked = 0
    for it in wanted:
        if it.get("place") or not use_network:
            continue
        if looked >= MAX_GEOCODE_LOOKUPS:
            break
        try:
            it["place"] = geocoding_service.reverse_details(it["center"][0], it["center"][1])
        except Exception:
            it["place"] = None
        looked += 1
    # Group members share the lead's place.
    leads = {it["key"]: it for it in items if it.get("groupLead")}
    for it in items:
        if it["kind"] == "stay" and not it.get("groupLead") and it.get("groupLeadKey") in leads:
            it["place"] = leads[it["groupLeadKey"]].get("place")

    for i, it in enumerate(items):
        if it["kind"] != "move":
            continue
        prev = next((items[k] for k in range(i - 1, -1, -1) if items[k]["kind"] != "move"), None)
        nxt = next((items[k] for k in range(i + 1, len(items)) if items[k]["kind"] != "move"), None)
        it["fromPlace"] = (prev or {}).get("place") if prev and _near(prev["center"], it["fromCoord"], 600) else None
        it["toPlace"] = (nxt or {}).get("place") if nxt and _near(nxt["center"], it["toCoord"], 600) else None
        for side, coord in (("fromPlace", it["fromCoord"]), ("toPlace", it["toCoord"])):
            if not it.get(side) and use_network and looked < MAX_GEOCODE_LOOKUPS and it.get("distanceKm", 0) >= 2:
                try:
                    it[side] = geocoding_service.reverse_details(coord[0], coord[1])
                except Exception:
                    it[side] = None
                looked += 1


def _match_records(items: list[dict], ctx: dict) -> None:
    """Link segments to what the travel already has instead of proposing duplicates."""
    # Accommodations ← stay groups
    for it in items:
        if it["kind"] != "stay" or not it.get("groupLead"):
            continue
        g0 = _parse_local(it["groupStartLocal"])
        g1 = _parse_local(it["groupEndLocal"])
        best = None
        for acc in ctx["accommodations"]:
            if _near(acc.get("coordinates"), it["center"], 500):
                best = acc
                break
            ci = _dt(acc, "actualCheckIn") or _dt(acc, "checkIn")
            co = _dt(acc, "actualCheckOut") or _dt(acc, "checkOut")
            if ci and co and g0 and g1 and not _coord(acc.get("coordinates")) and _window_overlap(ci, co, g0, g1) > 0.5:
                best = acc
        if not best:
            continue
        changes: dict = {}
        cur_in = _dt(best, "actualCheckIn")
        cur_out = _dt(best, "actualCheckOut")
        if g0 and (not cur_in or abs((cur_in - g0).total_seconds()) > 1800):
            changes["actualCheckIn"] = it["groupStartLocal"]
        if g1 and (not cur_out or abs((cur_out - g1).total_seconds()) > 1800):
            changes["actualCheckOut"] = it["groupEndLocal"]
        if not _coord(best.get("coordinates")):
            changes["coordinates"] = it["center"]
        it["match"] = {
            "entity": "accommodation", "id": best.get("id"), "name": best.get("name") or "Nocleg",
            "action": "update" if changes else "link", "changes": changes,
        }
        it["place"] = {"name": best.get("name"), "city": best.get("city"), "address": best.get("address")}
        it["accepted"] = bool(changes)

    # Transports ← moves
    pools = [("flight", r) for r in ctx["flights"]] + [("carTrip", r) for r in ctx["carTrips"]] + \
            [("otherTransport", r) for r in ctx["others"]]
    used: set[str] = set()
    for it in items:
        if it["kind"] != "move":
            continue
        s0, s1 = _parse_local(it["startLocal"]), _parse_local(it["endLocal"])
        if not s0 or not s1:
            continue
        best, best_score = None, 0.0
        for kind, rec in pools:
            if rec.get("id") in used:
                continue
            r0, r1 = _transport_window(kind, rec)
            if not r0:
                continue
            if r1 and r1 > r0:
                score = _window_overlap(r0, r1, s0, s1)
            else:
                score = 1.0 if abs((r0 - s0).total_seconds()) <= 90 * 60 and r0.hour != 0 else 0.0
            if kind == "flight" and it["mode"] != "flight" and it.get("distanceKm", 0) < 50:
                score *= 0.3
            if score > best_score:
                best, best_score = (kind, rec), score
        if not best or best_score < 0.4:
            continue
        kind, rec = best
        used.add(rec.get("id"))
        has_track = bool(rec.get("gpxUrl") or rec.get("csvFile"))
        attach = not has_track and it.get("pointCount", 0) >= 10
        it["match"] = {
            "entity": kind, "id": rec.get("id"), "name": _record_title(kind, rec),
            "action": "attachTrack" if attach else "link", "changes": {},
        }
        it["accepted"] = attach

    # Activities ← visits
    for it in items:
        if it["kind"] != "visit":
            continue
        s0, s1 = _parse_local(it["startLocal"]), _parse_local(it["endLocal"])
        for act in ctx["activities"]:
            if act.get("date") != it["startLocal"][:10]:
                continue
            at = _parse_local(f"{act['date']}T{act['time']}") if act.get("time") else None
            near = _near(act.get("coordinates"), it["center"], 350)
            in_window = bool(at and s0 and s1 and (s0.replace(minute=0) <= at <= s1))
            if near or (in_window and not _coord(act.get("coordinates"))):
                changes = {}
                if not _coord(act.get("coordinates")):
                    changes["coordinates"] = it["center"]
                if not act.get("time"):
                    changes["time"] = _hhmm(it["startLocal"])
                it["match"] = {
                    "entity": "activity", "id": act.get("id"), "name": act.get("name") or "Aktywność",
                    "action": "update" if changes else "link", "changes": changes,
                }
                it["place"] = it.get("place") or {"name": act.get("name"), "city": act.get("location")}
                it["accepted"] = bool(changes)
                break


def _attach_notes_and_photos(items: list[dict], rec: dict, photos: list[dict], points: list[dict]) -> tuple[list[dict], list[dict]]:
    """Notes/photos → the segment they happened in. Returns (loose notes, geotag proposals)."""
    loose: list[dict] = []
    for note in rec.get("notes") or []:
        t = note.get("t") or 0
        host = next((it for it in items if it["start"] - 120 <= t <= it["end"] + 120), None)
        if host is None and items:
            host = min(items, key=lambda it: min(abs(it["start"] - t), abs(it["end"] - t)))
            if min(abs(host["start"] - t), abs(host["end"] - t)) > 3600:
                host = None
        if host is not None:
            host["noteIds"].append(note["id"])
        else:
            loose.append(note)

    geotags: list[dict] = []
    for ph in photos:
        local = _parse_local(ph.get("date"))
        if not local:
            continue
        host = None
        for it in items:
            a, b = _parse_local(it["startLocal"]), _parse_local(it["endLocal"])
            if a and b and a <= local <= b:
                host = it
                break
        if host is None:
            continue
        if len(host["photoIds"]) < 24:
            host["photoIds"].append(ph["id"])
        if _coord(ph.get("coordinates")):
            continue
        if host["kind"] == "move":
            # local wall clock → epoch through the segment's zone, then nearest fix.
            from zoneinfo import ZoneInfo
            try:
                epoch = local.replace(tzinfo=ZoneInfo(host.get("tz") or "UTC")).timestamp()
            except Exception:
                epoch = local.replace(tzinfo=timezone.utc).timestamp()
            fix = nearest_point(points, epoch)
            coord = [round(fix["lat"], 6), round(fix["lon"], 6)] if fix else None
        else:
            coord = host["center"]
        if coord:
            geotags.append({"photoId": ph["id"], "coordinates": coord, "itemKey": host["key"], "date": ph.get("date")})
    return loose, geotags


def _note_texts(item: dict, notes_by_id: dict) -> list[str]:
    return [notes_by_id[n]["text"] for n in item.get("noteIds") or [] if n in notes_by_id]


def build_proposal(item: dict, notes_by_id: dict) -> Optional[dict]:
    """Default record for a segment. AI overrides (title/category/description/mode)
    are read from the item so a refined item rebuilds its proposal consistently."""
    if item.get("match"):
        return None
    kind = item["kind"]
    notes = "\n".join(_note_texts(item, notes_by_id))
    place = item.get("place")
    rec_note = "Z rejestracji GPS"

    if kind == "stay":
        if not item.get("groupLead"):
            return None
        name = item.get("title") or _place_label(place, "Nocleg")
        data = {
            "name": name,
            "city": _city(place),
            "address": (place or {}).get("address"),
            "coordinates": item["center"],
            "checkIn": item["groupStartLocal"],
            "checkOut": item["groupEndLocal"],
            "actualCheckIn": item["groupStartLocal"],
            "actualCheckOut": item["groupEndLocal"],
            "notes": "\n".join(x for x in [item.get("description"), notes] if x) or None,
        }
        return {"entity": "accommodation", "data": data}

    if kind in ("visit", "stop"):
        name = item.get("title") or (place or {}).get("name") or f"Postój — {_city(place) or 'miejsce'}"
        category = item.get("category") if item.get("category") in ACTIVITY_CATEGORIES else "Atrakcja"
        data = {
            "kind": "activity",
            "name": name,
            "date": item["startLocal"][:10],
            "time": _hhmm(item["startLocal"]),
            "category": category,
            "location": _city(place),
            "address": (place or {}).get("address"),
            "coordinates": item["center"],
            "description": item.get("description"),
            "notes": "\n".join(x for x in [notes, f"{rec_note}: {_hhmm(item['startLocal'])}–{_hhmm(item['endLocal'])} ({item['durationMin']} min)"] if x),
        }
        return {"entity": "activity", "data": data}

    # moves
    mode = item.get("mode") or "other"
    # Transport endpoints read best as a named place or a town — never a street address.
    frm = (item.get("fromPlace") or {}).get("name") or _city(item.get("fromPlace")) or "Start"
    to = (item.get("toPlace") or {}).get("name") or _city(item.get("toPlace")) or "Cel"
    frm = item.get("fromName") or frm
    to = item.get("toName") or to
    stat = f"{rec_note}: {item['distanceKm']} km, śr. {item['avgKmh']} km/h"
    note_text = "\n".join(x for x in [item.get("description"), notes, stat] if x)
    if mode == "flight":
        fp, tp = item.get("fromPlace") or {}, item.get("toPlace") or {}
        return {"entity": "flight", "data": {
            "from": {"city": item.get("fromName") or fp.get("city") or frm, "country": fp.get("country"), "coordinates": item["fromCoord"]},
            "to": {"city": item.get("toName") or tp.get("city") or to, "country": tp.get("country"), "coordinates": item["toCoord"]},
            "departureTime": item["startLocal"],
            "arrivalTime": item["endLocal"],
            "notes": note_text,
        }}
    if mode == "car":
        return {"entity": "carTrip", "data": {
            "from": frm, "to": to,
            "fromCoordinates": item["fromCoord"], "toCoordinates": item["toCoord"],
            "date": item["startLocal"][:10], "departureTime": _hhmm(item["startLocal"]),
            "arrivalDate": item["endLocal"][:10], "arrivalTime": _hhmm(item["endLocal"]),
            "distance": item["distanceKm"],
            "notes": note_text,
        }}
    return {"entity": "otherTransport", "data": {
        "type": mode if mode in OTHER_TRANSPORT_TYPES else "other",
        "from": frm, "to": to,
        "fromCoordinates": item["fromCoord"], "toCoordinates": item["toCoord"],
        "departureTime": item["startLocal"], "arrivalTime": item["endLocal"],
        "distance": item["distanceKm"],
        "notes": note_text,
    }}


def _default_accept(item: dict) -> bool:
    if item.get("match"):
        return item.get("accepted", False)
    if item["kind"] == "stay":
        return bool(item.get("groupLead"))
    if item["kind"] == "visit":
        return item.get("durationMin", 0) >= 20 or bool(item.get("noteIds")) or bool(item.get("photoIds"))
    if item["kind"] == "stop":
        return False
    if item.get("mode") == "walk":
        return item.get("distanceKm", 0) >= 1.5
    return item.get("distanceKm", 0) >= 1.0


def _summary(items: list[dict], extras: list[dict], geotags: list[dict]) -> dict:
    by_kind: dict[str, int] = {}
    for it in items:
        p = it.get("proposal")
        if it.get("accepted") and p:
            by_kind[p["entity"]] = by_kind.get(p["entity"], 0) + 1
    return {
        "segments": len(items),
        "proposed": sum(by_kind.values()),
        "byEntity": by_kind,
        "updates": sum(1 for it in items if it.get("match") and it["match"]["action"] != "link" and it.get("accepted")),
        "linked": sum(1 for it in items if it.get("match")),
        "extras": len(extras),
        "geotags": len(geotags),
        "distanceKm": round(sum(it.get("distanceKm", 0) for it in items if it["kind"] == "move"), 1),
        "days": sorted({it["startLocal"][:10] for it in items}),
    }


def _rematch(user_id: int, rec: dict) -> None:
    """The recording moved to another trip: link the draft's unsaved items to that trip's
    records instead of the previous one's. Names, modes and other proposals stay."""
    draft = rec["draft"]
    items = draft.get("items") or []
    before = {it["key"]: it.pop("match", None) for it in items if not it.get("applied")}
    kept = {it["key"]: it.get("accepted", False) for it in items}
    ctx = _travel_context(user_id, rec.get("travelId"))
    # an item saved earlier is already a record of its trip
    saved = {it["applied"]["id"] for it in items if it.get("applied")}
    for name in ("accommodations", "flights", "carTrips", "others", "activities"):
        ctx[name] = [r for r in ctx[name] if r.get("id") not in saved]
    waiting = [it for it in items if it["key"] in before]
    _match_records(waiting, ctx)
    notes_by_id = {n["id"]: n for n in rec.get("notes") or []}
    for it in waiting:
        if it.get("match"):
            it["proposal"] = None
        elif before[it["key"]]:
            it["proposal"] = build_proposal(it, notes_by_id)
            it["accepted"] = _default_accept(it) if it["proposal"] else False
        else:
            it["accepted"] = kept[it["key"]]
    draft["generatedAt"] = _now_iso()
    draft["summary"] = _summary(items, draft.get("extras") or [], draft.get("geotags") or [])


def analyze(user_id: int, rec_id: str, use_ai: bool = False, use_network: bool = True) -> dict:
    with db() as conn:
        rec = _load(conn, user_id, rec_id)
    if not rec:
        raise LookupError("Nie znaleziono rejestracji")
    points = load_points(user_id, rec_id)
    if len(points) < 2:
        raise ValueError("Za mało punktów, żeby przeanalizować trasę.")

    # Before matching: only with the trip known are its stays, transports and activities found.
    _assign_by_date(user_id, rec, points)

    segments = segment_track(points)
    items = _make_items(segments)
    ctx = _travel_context(user_id, rec.get("travelId"))
    _match_records(items, ctx)
    _name_places(items, use_network=use_network)

    known = {p["id"] for p in ctx["photos"]}
    photos = ctx["photos"] + [p for p in _load_photos(user_id, rec.get("photoIds") or []) if p["id"] not in known]
    loose_notes, geotags = _attach_notes_and_photos(items, rec, photos, points)
    notes_by_id = {n["id"]: n for n in rec.get("notes") or []}

    for it in items:
        it["proposal"] = build_proposal(it, notes_by_id)
        it["accepted"] = _default_accept(it) if (it.get("proposal") or it.get("match")) else False

    extras: list[dict] = []
    remarks: list[str] = []
    model = None
    if use_ai:
        model, remarks = _ai_refine(user_id, rec, ctx, items, extras, notes_by_id, loose_notes)

    draft = {
        "generatedAt": _now_iso(),
        "usedAi": bool(model),
        "model": model,
        "items": items,
        "extras": extras,
        "geotags": geotags,
        "looseNotes": [n["id"] for n in loose_notes],
        "remarks": remarks,
    }
    draft["summary"] = _summary(items, extras, geotags)
    with db() as conn:
        fresh = _load(conn, user_id, rec_id) or rec
        if rec.get("travelAuto") and not fresh.get("travelId") and not fresh.get("travelManual"):
            fresh["travelId"], fresh["travelAuto"] = rec["travelId"], True
        rec = fresh
        rec["draft"] = draft
        if rec.get("status") != "recording":
            rec["status"] = "analyzed"
        _save(conn, user_id, rec)
    return draft


# ── AI refinement ───────────────────────────────────────────────────────────

_AI_SYSTEM = """Jesteś asystentem aplikacji podróżniczej. Dostajesz wynik automatycznego podziału
zapisu GPS z telefonu na odcinki (postoje i przejazdy) wraz z nazwami miejsc z geokodera,
dopasowaniami do istniejących rekordów podróży oraz notatkami głosowymi podróżnika
(rozpoznana mowa — mogą zawierać literówki).

Twoje zadanie:
1. Popraw rodzaj transportu tam, gdzie profil prędkości i miejsca na to wskazują
   (np. przejazd między dworcami → train, wzdłuż linii autobusowej z wieloma krótkimi
   postojami → bus, krótki przejazd samochodem w mieście zakończony wysiadką → taxi,
   przeprawa przez wodę → ferry). Dozwolone: flight, car, train, bus, ferry, metro, tram,
   taxi, walk, bicycle, scooter, cable_car, tuk-tuk, other.
2. Nadaj krótkie, konkretne polskie nazwy postojom (nazwa obiektu/atrakcji, jeśli wynika
   z geokodera lub notatki; inaczej rzeczowo, np. „Postój w Sintrze”) i kategorie:
   Muzeum, Restauracja, Atrakcja, Sport, Natura, Kultura, Wycieczka, Inne.
3. Zdecyduj, które odcinki warto zapisać (accept). Odrzucaj szum: krótkie postoje w ruchu,
   kręcenie się pod noclegiem, krótkie spacery bez znaczenia.
4. Notatki głosowe zamień na wpisy, NIE przepisuj ich jako dziennika:
   - wydatek/zakup z kwotą → extras z entity "purchase" (kategoria z listy: Wiza, Magnesy,
     Pocztówki, Figurki, Tkaniny, Jedzenie, Akcesoria, Pluszak, Sztuka, Koszulka, Brelok,
     Alkohol, Biżuteria, Inne) albo cena aktywności (pole price/currency w items),
   - nazwa hotelu, atrakcji, restauracji → nazwa odpowiedniego odcinka,
   - fakt o przejeździe (numer pociągu, przewoźnik) → description przejazdu,
   - aktywność bez śladu GPS → extras z entity "activity".
5. Nie wymyślaj faktów: żadnych ocen, wrażeń ani informacji spoza danych i notatek.
   Liczby (kwoty, czasy) bierz wyłącznie z notatek i danych.

Odpowiedz WYŁĄCZNIE obiektem JSON:
{"items":[{"key":"s3","accept":true,"mode":"bus","title":"…","category":"Muzeum",
  "fromName":"…","toName":"…","description":"…","price":12,"currency":"EUR","operator":"…"}],
 "extras":[{"entity":"purchase","afterKey":"s3","noteIds":["n1"],
  "data":{"name":"…","date":"RRRR-MM-DD","time":"GG:MM","price":5,"currency":"EUR",
  "category":"Magnesy","location":"…","notes":"…"}}],
 "remarks":["krótkie uwagi dla użytkownika, np. o niepewnych odcinkach"]}
Pomijaj w items pola, których nie zmieniasz. Klucze "key" i "noteIds" przepisuj dokładnie."""


def _ai_item_view(it: dict, notes_by_id: dict) -> dict:
    v: dict = {
        "key": it["key"], "kind": it["kind"], "from": it["startLocal"], "to": it["endLocal"],
        "min": it.get("durationMin"),
    }
    if it["kind"] == "move":
        v.update({"mode": it.get("mode"), "conf": it.get("modeConfidence"), "km": it.get("distanceKm"),
                  "avgKmh": it.get("avgKmh"), "p85Kmh": it.get("p85Kmh"),
                  "fromPlace": it.get("fromPlace"), "toPlace": it.get("toPlace")})
    else:
        v.update({"place": it.get("place"), "night": it.get("night") or None,
                  "stayGroup": it.get("stayGroup")})
    if it.get("match"):
        v["existing"] = {"entity": it["match"]["entity"], "name": it["match"]["name"]}
    notes = [{"id": n, "text": notes_by_id[n]["text"]} for n in it.get("noteIds") or [] if n in notes_by_id]
    if notes:
        v["notes"] = notes
    if it.get("photoIds"):
        v["photos"] = len(it["photoIds"])
    v["defaultAccept"] = it.get("accepted")
    return {k: val for k, val in v.items() if val not in (None, [], {})}


def _ai_refine(user_id, rec, ctx, items, extras, notes_by_id, loose_notes) -> tuple[Optional[str], list[str]]:
    from .openrouter_client import complete_json

    travel = ctx.get("travel") or {}
    payload = {
        "travel": {k: travel.get(k) for k in ("name", "startDate", "endDate", "countries") if travel.get(k)},
        "segments": [_ai_item_view(it, notes_by_id) for it in items if it["kind"] != "stop" or it.get("noteIds")],
        "unplacedNotes": [{"id": n["id"], "text": n["text"],
                           "at": to_local(n["t"], timezone_for(n["lat"], n["lon"]) if n.get("lat") is not None else None).strftime("%Y-%m-%dT%H:%M")}
                          for n in loose_notes],
    }
    prompt = "Dane rejestracji (JSON):\n" + json.dumps(payload, ensure_ascii=False, default=str)
    parsed, model = complete_json(
        _AI_SYSTEM, prompt, max_tokens=16000, usage_user_id=user_id,
        usage_operation="recorder_analyze", feature="recorder",
    )
    by_key = {it["key"]: it for it in items}
    for upd in parsed.get("items") or []:
        it = by_key.get(str(upd.get("key")))
        if not it:
            continue
        if it["kind"] == "move" and upd.get("mode") in MODE_LABELS:
            it["mode"] = upd["mode"]
            it["modeConfidence"] = max(it.get("modeConfidence") or 0, 0.75)
            it["aiMode"] = True
        for k in ("title", "category", "fromName", "toName", "description"):
            if isinstance(upd.get(k), str) and upd[k].strip():
                it[k] = upd[k].strip()
        if upd.get("description"):
            it["aiNote"] = upd["description"]
        it["proposal"] = build_proposal(it, notes_by_id)
        if it["proposal"]:
            data = it["proposal"]["data"]
            if isinstance(upd.get("price"), (int, float)):
                key = "tripCost" if it["proposal"]["entity"] == "carTrip" else "price"
                data[key] = upd["price"]
                if upd.get("currency"):
                    data["tripCurrency" if key == "tripCost" else "currency"] = str(upd["currency"]).upper()[:3]
            if upd.get("operator") and it["proposal"]["entity"] == "otherTransport":
                data["operator"] = upd["operator"]
        if isinstance(upd.get("accept"), bool) and (it.get("proposal") or (it.get("match") and it["match"]["action"] != "link")):
            it["accepted"] = upd["accept"]

    for ex in parsed.get("extras") or []:
        entity = ex.get("entity")
        data = ex.get("data") if isinstance(ex.get("data"), dict) else None
        if entity not in ("purchase", "activity") or not data or not data.get("name"):
            continue
        cats = PURCHASE_CATEGORIES if entity == "purchase" else ACTIVITY_CATEGORIES
        data = {k: v for k, v in data.items() if k in (
            "name", "date", "time", "price", "currency", "category", "location", "notes", "coordinates", "description")}
        data["kind"] = entity
        if data.get("category") not in cats:
            data["category"] = "Inne"
        host = by_key.get(str(ex.get("afterKey")))
        if host and not data.get("coordinates"):
            data["coordinates"] = host.get("center") or host.get("toCoord")
        if host and not data.get("date"):
            data["date"] = host["startLocal"][:10]
        extras.append({
            "key": f"x{len(extras)}", "entity": entity, "afterKey": host["key"] if host else None,
            "noteIds": [n for n in ex.get("noteIds") or [] if n in notes_by_id],
            "data": data, "accepted": True,
        })
    remarks = [str(r)[:300] for r in parsed.get("remarks") or [] if r][:10]
    return model, remarks


# ── apply ───────────────────────────────────────────────────────────────────

def _move_kmh(dist_km: float, minutes: float) -> float:
    return round(dist_km / (minutes / 60), 1) if minutes else 0.0


def merge_moves(user_id: int, rec_id: str, first: str, last: str) -> dict:
    """Join the legs from ``first`` to ``last`` (both moves) into one, swallowing the
    stops between them — a technical stop, a change of nothing. Only short stops and
    visits may lie between; a night stay or a matched/applied item may not. The parts
    are kept on the merged leg (``mergedFrom``) so ``split_move`` can restore them."""
    with db() as conn:
        rec = _load(conn, user_id, rec_id)
    if not rec:
        raise LookupError("Nie znaleziono rejestracji")
    draft = rec.get("draft") or {}
    items: list[dict] = draft.get("items") or []
    keys = [it["key"] for it in items]
    if first not in keys or last not in keys:
        raise ValueError("Nie ma takiego odcinka")
    i, j = sorted((keys.index(first), keys.index(last)))
    run = items[i:j + 1]
    if len(run) < 2 or run[0]["kind"] != "move" or run[-1]["kind"] != "move":
        raise ValueError("Połączyć można tylko przejazdy")
    for it in run:
        if it.get("applied"):
            raise ValueError("Ten odcinek jest już zapisany w podróży")
        if it["kind"] == "stay":
            raise ValueError("Między przejazdami jest nocleg — tych przejazdów nie da się połączyć")
    moves = [it for it in run if it["kind"] == "move"]
    a, b = run[0], run[-1]
    main = max(moves, key=lambda m: m.get("distanceKm") or 0)
    dist = round(sum(m.get("distanceKm") or 0 for m in moves), 2)
    minutes = round((b["end"] - a["start"]) / 60)
    merged = {
        **a,
        "mode": main.get("mode"),
        "modeConfidence": min(m.get("modeConfidence") or 0 for m in moves),
        "end": b["end"], "endLocal": b["endLocal"], "tzEnd": b.get("tzEnd"),
        "toCoord": b["toCoord"], "toPlace": b.get("toPlace"), "toName": b.get("toName"),
        "distanceKm": dist, "durationMin": minutes,
        # average while moving: the stops in between do not slow the leg down
        "avgKmh": _move_kmh(dist, sum(m.get("durationMin") or 0 for m in moves)),
        "p85Kmh": max(m.get("p85Kmh") or 0 for m in moves),
        "maxKmh": max(m.get("maxKmh") or 0 for m in moves),
        "pointCount": sum(it.get("pointCount") or 0 for it in run),
        "noteIds": [n for it in run for n in it.get("noteIds") or []],
        "photoIds": [p for it in run for p in it.get("photoIds") or []],
        "stopsInside": sum(1 for it in run if it["kind"] != "move") + sum(m.get("stopsInside") or 0 for m in moves),
        "mergedFrom": [x for it in run for x in (it.get("mergedFrom") or [it])],
        "match": None,
    }
    merged.pop("proposal", None)
    notes_by_id = {n["id"]: n for n in rec.get("notes") or []}
    merged["proposal"] = build_proposal(merged, notes_by_id)
    merged["accepted"] = True
    gone = {it["key"] for it in run[1:]}
    for ex in draft.get("extras") or []:
        if ex.get("afterKey") in gone:
            ex["afterKey"] = merged["key"]
    draft["items"] = items[:i] + [merged] + items[j + 1:]
    return _save_draft(user_id, rec_id, draft)


def split_move(user_id: int, rec_id: str, key: str) -> dict:
    """Undo ``merge_moves``: put the original legs and stops back."""
    with db() as conn:
        rec = _load(conn, user_id, rec_id)
    if not rec:
        raise LookupError("Nie znaleziono rejestracji")
    draft = rec.get("draft") or {}
    items: list[dict] = draft.get("items") or []
    idx = next((n for n, it in enumerate(items) if it["key"] == key), None)
    if idx is None or not items[idx].get("mergedFrom"):
        raise ValueError("Ten przejazd nie jest połączony")
    if items[idx].get("applied"):
        raise ValueError("Ten odcinek jest już zapisany w podróży")
    parts = [dict(p) for p in items[idx]["mergedFrom"]]
    draft["items"] = items[:idx] + parts + items[idx + 1:]
    return _save_draft(user_id, rec_id, draft)


def _save_draft(user_id: int, rec_id: str, draft: dict) -> dict:
    draft["summary"] = _summary(draft.get("items") or [], draft.get("extras") or [], draft.get("geotags") or [])
    with db() as conn:
        rec = _load(conn, user_id, rec_id)
        if not rec:
            raise LookupError("Nie znaleziono rejestracji")
        rec["draft"] = draft
        _save(conn, user_id, rec)
    return draft


def _gpx_bytes(points: list[dict], name: str) -> bytes:
    def iso(t):
        return datetime.fromtimestamp(t, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    pts = "".join(
        f'<trkpt lat="{p["lat"]:.6f}" lon="{p["lon"]:.6f}">'
        + (f'<ele>{p["alt"]:.1f}</ele>' if p.get("alt") is not None else "")
        + f'<time>{iso(p["t"])}</time></trkpt>'
        for p in points
    )
    safe = (name or "Rejestracja").replace("&", "&amp;").replace("<", "&lt;")
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<gpx version="1.1" creator="OpenTravels Rejestrator" xmlns="http://www.topografix.com/GPX/1/1">'
        f"<trk><name>{safe}</name><trkseg>{pts}</trkseg></trk></gpx>"
    ).encode("utf-8")


_TRACK_TYPE = {"flight": "flight", "carTrip": "car_trip", "otherTransport": "other_transport"}


def _create_travel_for(user_id: int, rec: dict, items: list[dict], name: Optional[str]) -> str:
    days = sorted({it["startLocal"][:10] for it in items} | {it["endLocal"][:10] for it in items})
    countries: list[str] = []
    cities: dict[tuple, set] = {}
    for it in items:
        for place in (it.get("place"), it.get("fromPlace"), it.get("toPlace")):
            if not place:
                continue
            c = place.get("country")
            if c and c not in countries:
                countries.append(c)
            if place.get("city"):
                cities.setdefault((c or "", place["city"]), set()).add(it["startLocal"][:10])
    return editor_service.create_travel(user_id, {
        "name": name or rec.get("name") or f"Podróż {days[0] if days else ''}".strip(),
        "startDate": days[0] if days else None,
        "endDate": days[-1] if days else None,
        "countries": countries,
        "participants": [],
        "visitedCities": [{"country": c, "city": city, "dates": sorted(d)} for (c, city), d in cities.items()],
        "tags": [],
    })


def apply_draft(user_id: int, rec_id: str, body: dict) -> dict:
    """Create/update the accepted draft items. ``body``:
       {"travelId"?: str, "newTravel"?: bool, "newTravelName"?: str,
        "items": {key: {"accepted": bool, "data"?: {...}}},
        "extras": {key: {"accepted": bool, "data"?: {...}}},
        "geotags": [photoId, …]}          # omitted → all proposed geotags
    Items already applied (from an earlier run) are skipped, so apply is re-runnable."""
    with db() as conn:
        rec = _load(conn, user_id, rec_id)
    if not rec:
        raise LookupError("Nie znaleziono rejestracji")
    draft = rec.get("draft")
    if not draft:
        raise ValueError("Najpierw przeanalizuj rejestrację.")
    wants_new = bool(body.get("newTravel") or body.get("newTravelName"))
    travel_id = body.get("travelId") or (None if wants_new else rec.get("travelId"))
    if not travel_id and not wants_new:
        # A new trip is made only when asked for or when no trip has these dates.
        travel_id = travel_for_points(user_id, load_points(user_id, rec_id))
        if travel_id:
            rec["travelId"] = travel_id
            _rematch(user_id, rec)
    items: list[dict] = draft.get("items") or []
    extras: list[dict] = draft.get("extras") or []
    item_edits = body.get("items") or {}
    extra_edits = body.get("extras") or {}

    for it in items:
        e = item_edits.get(it["key"])
        if isinstance(e, dict):
            if isinstance(e.get("accepted"), bool):
                it["accepted"] = e["accepted"]
            if isinstance(e.get("data"), dict) and it.get("proposal"):
                it["proposal"]["data"] = {**it["proposal"]["data"], **e["data"]}
            if e.get("entity") in ("flight", "carTrip", "otherTransport") and it.get("proposal") and it["kind"] == "move":
                it["mode"] = {"flight": "flight", "carTrip": "car"}.get(e["entity"], it.get("mode") if it.get("mode") not in ("flight", "car") else "other")
                keep = it["proposal"]["data"]
                it["proposal"] = build_proposal(it, {n["id"]: n for n in rec.get("notes") or []}) or it["proposal"]
                for k in ("notes", "price", "currency"):
                    if keep.get(k) and k in it["proposal"]["data"]:
                        it["proposal"]["data"][k] = keep[k]
    for ex in extras:
        e = extra_edits.get(ex["key"])
        if isinstance(e, dict):
            if isinstance(e.get("accepted"), bool):
                ex["accepted"] = e["accepted"]
            if isinstance(e.get("data"), dict):
                ex["data"] = {**ex["data"], **e["data"]}

    if travel_id:
        with db() as conn:
            if not conn.execute("SELECT 1 FROM travels WHERE id=? AND user_id=?", (travel_id, user_id)).fetchone():
                raise ValueError("Nie znaleziono podróży")
    created: list[dict] = []
    if not travel_id:
        travel_id = _create_travel_for(user_id, rec, items, body.get("newTravelName"))
        created.append({"kind": "travel", "id": travel_id})

    points = None
    errors: list[str] = []
    for it in items:
        if not it.get("accepted") or it.get("applied"):
            continue
        try:
            match = it.get("match")
            if match and match["action"] in ("update", "attachTrack"):
                if match["action"] == "update" and match["changes"]:
                    if match["entity"] == "accommodation":
                        editor_service.update_accommodation(user_id, travel_id, match["id"], match["changes"])
                    elif match["entity"] == "activity":
                        editor_service.update_expense_item(user_id, match["id"], match["changes"])
                elif match["action"] == "attachTrack":
                    points = points if points is not None else load_points(user_id, rec_id)
                    seg_pts = points_between(points, it["start"], it["end"])
                    if len(seg_pts) >= 2:
                        editor_service.upload_gpx(user_id, _TRACK_TYPE[match["entity"]], match["id"],
                                                  _gpx_bytes(seg_pts, match["name"]), "rejestracja.gpx")
                it["applied"] = {"entity": match["entity"], "id": match["id"], "action": match["action"]}
                created.append({"kind": match["entity"], "id": match["id"], "action": match["action"], "name": match["name"]})
                continue
            prop = it.get("proposal")
            if not prop:
                continue
            entity, data = prop["entity"], dict(prop["data"])
            data = {k: v for k, v in data.items() if v not in (None, "")}
            if entity == "accommodation":
                new_id = editor_service.add_accommodation(user_id, travel_id, data)
            elif entity == "activity":
                new_id = editor_service.create_expense_item(user_id, travel_id, {**data, "kind": "activity"})
            elif entity == "flight":
                new_id = editor_service.create_flight(user_id, travel_id, data)
            elif entity == "carTrip":
                new_id = editor_service.create_car_trip(user_id, travel_id, data)
            elif entity == "otherTransport":
                new_id = editor_service.create_other_transport(user_id, travel_id, data)
            else:
                continue
            if entity in _TRACK_TYPE and it.get("pointCount", 0) >= 5:
                points = points if points is not None else load_points(user_id, rec_id)
                seg_pts = points_between(points, it["start"], it["end"])
                if len(seg_pts) >= 5:
                    editor_service.upload_gpx(user_id, _TRACK_TYPE[entity], new_id, _gpx_bytes(seg_pts, "Rejestracja"), "rejestracja.gpx")
            it["applied"] = {"entity": entity, "id": new_id, "action": "create"}
            created.append({"kind": entity, "id": new_id, "action": "create",
                            "name": data.get("name") or f"{data.get('from', '')} → {data.get('to', '')}"})
        except Exception as exc:  # one bad item must not lose the rest
            log.exception("recorder apply failed for %s", it.get("key"))
            errors.append(f"{it.get('key')}: {exc}")

    for ex in extras:
        if not ex.get("accepted") or ex.get("applied"):
            continue
        try:
            data = {k: v for k, v in ex["data"].items() if v not in (None, "")}
            new_id = editor_service.create_expense_item(user_id, travel_id, {**data, "kind": ex["entity"]})
            ex["applied"] = {"entity": ex["entity"], "id": new_id, "action": "create"}
            created.append({"kind": ex["entity"], "id": new_id, "action": "create", "name": data.get("name")})
        except Exception as exc:
            errors.append(f"{ex.get('key')}: {exc}")

    wanted_geotags = body.get("geotags")
    for g in draft.get("geotags") or []:
        if g.get("applied") or (isinstance(wanted_geotags, list) and g["photoId"] not in wanted_geotags):
            continue
        if editor_service.update_photo(user_id, g["photoId"], {"coordinates": g["coordinates"]}):
            g["applied"] = True
            created.append({"kind": "photoLocation", "id": g["photoId"], "action": "update"})

    # Photos taken in the recorder before it had a travel join the travel now.
    rec_photos = rec.get("photoIds") or []
    if rec_photos:
        with db() as conn:
            for pid in rec_photos:
                row = conn.execute("SELECT data, travel_id FROM photos WHERE id=? AND user_id=?", (pid, user_id)).fetchone()
                if row and not row["travel_id"]:
                    d = json.loads(row["data"])
                    d["travelId"] = travel_id
                    conn.execute("UPDATE photos SET travel_id=?, data=? WHERE id=? AND user_id=?",
                                 (travel_id, json.dumps(d), pid, user_id))

    with db() as conn:
        fresh = _load(conn, user_id, rec_id) or rec
        fresh["draft"] = draft
        fresh["travelId"] = travel_id
        fresh["status"] = "applied" if fresh.get("status") != "recording" else "recording"
        fresh["appliedAt"] = _now_iso()
        _save(conn, user_id, fresh)
    return {"ok": not errors, "travelId": travel_id, "created": created, "errors": errors}
