"""Where was I when this photo was taken? — hints for placing photos without GPS.

The photo editor (web + Android) asks for hints for the selected photos and
shows them next to the map: a recorder fix at that minute, the flight/train in
progress (with the position interpolated along its track), the stay covering
the night, activities, purchases and other geotagged photos close in time.

**Clock rule.** The NAS library is the camera's archive and the camera keeps
Polish time all year round (it is never re-set abroad — in practice 99.99 % of
the files), so a NAS file's EXIF ``DateTimeOriginal`` is read as
``Europe/Warsaw`` wall time and converted to UTC. Every record (flight times,
check-ins, activities) is local time at its own place, so it is converted with
its own zone (stored ``timezone`` or the zone of its coordinates). Comparing in
UTC means a photo shot at 19:04 "Polish time" in Bangkok lands on what really
happened at 00:04 there.

Pure read-only: nothing here writes, so it can be called on every selection.
"""
from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Iterable, List, Optional, Tuple
from zoneinfo import ZoneInfo

from .. import modules
from ..instance import home_timezone
from ..database import db
from .derived_fields import _as_coord, _tz_for
from ..i18n import t

# how far from the photo's moment a record still counts as a hint
WINDOW = timedelta(hours=6)
# a NAS file without an EXIF time only knows its day (folder date, noon placeholder)
DAY_ONLY_SOURCES = {"folder", "month", "filename", "path", "mtime"}

KIND_LABEL = {
    "recorder": "Rejestrator GPS",
    "flight": "Lot",
    "transport": "Przejazd",
    "car": "Samochód",
    "stay": "Nocleg",
    "activity": "Aktywność",
    "purchase": "Zakup",
    "timeline": "Oś podróży",
    "photo": "Zdjęcie z GPS",
}


# ── time helpers ───────────────────────────────────────────────────────────────

def _zone(name: Optional[str]) -> Optional[ZoneInfo]:
    if not name:
        return None
    try:
        return ZoneInfo(name)
    except Exception:
        return None


def _parse_naive(raw: Any) -> Optional[datetime]:
    if not raw or not isinstance(raw, str):
        return None
    s = raw.strip().replace(" ", "T")
    for fmt, n in (("%Y-%m-%dT%H:%M:%S", 19), ("%Y-%m-%dT%H:%M", 16), ("%Y-%m-%d", 10)):
        try:
            return datetime.strptime(s[:n], fmt)
        except ValueError:
            continue
    return None


def to_utc(local: Optional[datetime], tz_name: Optional[str]) -> Optional[datetime]:
    """Naive local wall time + IANA zone → aware UTC (zone unknown → Polish time)."""
    if local is None:
        return None
    if local.tzinfo is not None:
        return local.astimezone(timezone.utc)
    z = _zone(tz_name) or ZoneInfo(home_timezone())
    return local.replace(tzinfo=z).astimezone(timezone.utc)


def _local_label(utc: datetime, tz_name: Optional[str]) -> str:
    z = _zone(tz_name) or ZoneInfo(home_timezone())
    return utc.astimezone(z).strftime("%Y-%m-%dT%H:%M")


def _minutes(raw: Any) -> Optional[float]:
    """Durations are stored either as minutes or as 'HH:MM[:SS]'."""
    if raw is None or raw == "":
        return None
    if isinstance(raw, (int, float)):
        return float(raw)
    if isinstance(raw, str):
        if ":" in raw:
            parts = [p for p in raw.split(":") if p.strip()]
            try:
                h, m = int(parts[0]), int(parts[1]) if len(parts) > 1 else 0
                return h * 60 + m
            except ValueError:
                return None
        try:
            return float(raw)
        except ValueError:
            return None
    return None


# ── geometry ───────────────────────────────────────────────────────────────────

def _km(a, b) -> float:
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 6371.0 * 2 * math.asin(min(1.0, math.sqrt(h)))


def _along(points: List[List[float]], frac: float) -> Optional[List[float]]:
    """Point at `frac` (0..1) of a polyline's length."""
    pts = [p for p in points if p and len(p) >= 2]
    if not pts:
        return None
    if len(pts) == 1:
        return [pts[0][0], pts[0][1]]
    seg = [_km(pts[i], pts[i + 1]) for i in range(len(pts) - 1)]
    total = sum(seg)
    if total <= 0:
        return [pts[0][0], pts[0][1]]
    goal = max(0.0, min(1.0, frac)) * total
    run = 0.0
    for i, d in enumerate(seg):
        if run + d >= goal and d > 0:
            k = (goal - run) / d
            a, b = pts[i], pts[i + 1]
            return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]
        run += d
    return [pts[-1][0], pts[-1][1]]


def _great_circle(a, b, frac: float) -> List[float]:
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    d = 2 * math.asin(math.sqrt(math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2))
    if d == 0:
        return [a[0], a[1]]
    A = math.sin((1 - frac) * d) / math.sin(d)
    B = math.sin(frac * d) / math.sin(d)
    x = A * math.cos(la1) * math.cos(lo1) + B * math.cos(la2) * math.cos(lo2)
    y = A * math.cos(la1) * math.sin(lo1) + B * math.cos(la2) * math.sin(lo2)
    z = A * math.sin(la1) + B * math.sin(la2)
    return [math.degrees(math.atan2(z, math.sqrt(x * x + y * y))), math.degrees(math.atan2(y, x))]


# ── photo moment ───────────────────────────────────────────────────────────────

def photo_moment(photo: Dict[str, Any]) -> Tuple[Optional[datetime], bool, str]:
    """(UTC moment, day_only, zone used) for an upload or a NAS item.

    NAS files: EXIF time is Polish wall time (see module doc); a folder-dated
    file only knows its day. Uploads keep ``date`` + ``time`` and sometimes a
    ``timezone``; without one they are camera files too → Polish time.
    """
    if photo.get("source") == "library":
        raw = photo.get("datePl") or photo.get("date") or ""  # `date` is already local at the place
        day_only = (photo.get("dateSource") or "") in DAY_ONLY_SOURCES or len(raw) < 16
        return to_utc(_parse_naive(raw), home_timezone()), day_only, home_timezone()
    # uploads: a camera keeps Polish time, a phone the local zone (services/photo_time.py)
    from .photo_time import clock_zone, wall_time
    wall, day_only = wall_time(photo)
    tz = clock_zone(photo)
    return to_utc(wall, tz), day_only, tz


# ── hint sources ───────────────────────────────────────────────────────────────

def _hint(kind: str, title: str, coords, at_utc: Optional[datetime], moment: datetime, *,
          tz: Optional[str] = None, detail: str = "", travel_id: Optional[str] = None,
          ref: Optional[str] = None, score: float = 0.5, span: Optional[str] = None) -> Optional[Dict[str, Any]]:
    c = _as_coord(coords)
    if not c:
        return None
    delta = None if at_utc is None else round((at_utc - moment).total_seconds() / 60)
    return {
        "kind": kind,
        "kindLabel": KIND_LABEL.get(kind, kind),
        "title": title,
        "detail": detail,
        "coordinates": [round(c[0], 6), round(c[1], 6)],
        "at": _local_label(at_utc, tz) if at_utc else None,
        "timezone": tz,
        "span": span,
        "deltaMinutes": delta,
        "travelId": travel_id,
        "ref": ref,
        "score": round(score, 3),
    }


def _closeness(delta_min: Optional[float], scale: float = 90.0) -> float:
    if delta_min is None:
        return 0.3
    return math.exp(-abs(delta_min) / scale)


def _recorder_hints(user_id: int, moment: datetime) -> List[Dict[str, Any]]:
    t = moment.timestamp()
    with db() as c:
        rows = c.execute(
            "SELECT t, lat, lon FROM recording_points WHERE user_id=? AND t BETWEEN ? AND ? ORDER BY ABS(t - ?) LIMIT 1",
            (user_id, t - 3 * 3600, t + 3 * 3600, t),
        ).fetchall()
    out = []
    for r in rows:
        at = datetime.fromtimestamp(r["t"], tz=timezone.utc)
        tz = _tz_for([r["lat"], r["lon"]])
        delta = (at - moment).total_seconds() / 60
        h = _hint("recorder", "Pozycja z rejestratora", [r["lat"], r["lon"]], at, moment, tz=tz,
                  detail="najbliższy zapisany punkt trasy", score=0.6 + 0.4 * _closeness(delta, 20))
        if h:
            out.append(h)
    return out


# a track whose times sit this far from the record's own times is another day's
TRACK_SLACK = timedelta(hours=12)


def _timed_track(rec: Dict[str, Any], flight: bool) -> List[Tuple[float, float, float]]:
    from ..api.map import track_file  # local: avoid an import cycle
    from .gpx_cache import parse_timed_trackpoints
    path = track_file(rec, flight)
    return parse_timed_trackpoints(path) if path else []


def leg_window(rec: Dict[str, Any], flight: bool, dep: Optional[datetime], arr: Optional[datetime]
               ) -> Tuple[Optional[datetime], Optional[datetime], List[Tuple[float, float, float]]]:
    """When the leg actually ran (UTC). A track with times (FR24 CSV, GPX with
    `<time>`) wins over the times typed in, which are often the timetable's:
    a delayed flight is still in the air after its scheduled arrival. The
    track counts only when it overlaps the record's own window (give or take
    TRACK_SLACK). Returns (departure, arrival, timed points or [])."""
    track = _timed_track(rec, flight) if (rec.get("gpxUrl") or rec.get("csvFile") or rec.get("routerFile") or rec.get("routeFile")) else []
    if len(track) < 2:
        return dep, arr, []
    t0 = datetime.fromtimestamp(track[0][0], timezone.utc)
    t1 = datetime.fromtimestamp(track[-1][0], timezone.utc)
    if t1 <= t0:
        return dep, arr, []
    ref0, ref1 = dep or arr, arr or dep
    if ref0 and ref1 and (t1 < ref0 - TRACK_SLACK or t0 > ref1 + TRACK_SLACK):
        return dep, arr, []
    return t0, t1, track


def _at_time(track: List[Tuple[float, float, float]], moment: datetime) -> List[float]:
    """The point of a timed track at `moment` (linear between its two fixes)."""
    ts = moment.timestamp()
    lo, hi = 0, len(track) - 1
    if ts <= track[0][0]:
        return [round(track[0][1], 6), round(track[0][2], 6)]
    if ts >= track[-1][0]:
        return [round(track[-1][1], 6), round(track[-1][2], 6)]
    while hi - lo > 1:
        mid = (lo + hi) // 2
        if track[mid][0] <= ts:
            lo = mid
        else:
            hi = mid
    (ta, la, oa), (tb, lb, ob) = track[lo], track[hi]
    f = (ts - ta) / max(1e-9, tb - ta)
    return [round(la + (lb - la) * f, 6), round(oa + (ob - oa) * f, 6)]


def _transport_hints(ds, moment: datetime) -> List[Dict[str, Any]]:
    from ..api.map import _load_flight_gps, _load_transport_gps  # local: avoid an import cycle

    out: List[Dict[str, Any]] = []

    def legs() -> Iterable[Tuple[str, dict, Any, Any, Optional[str], Optional[str], str, str]]:
        for f in ds.flights:
            fr, to = f.get("from") or {}, f.get("to") or {}
            title = f"{fr.get('airport') or fr.get('city') or '?'} → {to.get('airport') or to.get('city') or '?'}"
            if f.get("flightNumber"):
                title += f" ({f['flightNumber']})"
            yield ("flight", f, fr.get("coordinates"), to.get("coordinates"),
                   fr.get("timezone"), to.get("timezone"), title, fr.get("city") or fr.get("airport") or "")
        for kind, items in (("transport", ds.other_transports), ("car", ds.car_trips)):
            for t in items:
                title = f"{t.get('from') or '?'} → {t.get('to') or '?'}"
                yield (kind, t, t.get("fromCoordinates"), t.get("toCoordinates"),
                       t.get("timezone") or (t.get("fromTimezone")), t.get("timezone") or t.get("toTimezone"),
                       title, t.get("type") or "")

    for kind, rec, fc, tc, ftz, ttz, title, sub in legs():
        fc, tc = _as_coord(fc), _as_coord(tc)
        if not fc and not tc:
            continue
        ftz = ftz or _tz_for(fc)
        ttz = ttz or _tz_for(tc) or ftz
        dep = to_utc(_parse_naive(rec.get("departureTime")), ftz)
        arr = to_utc(_parse_naive(rec.get("arrivalTime")), ttz)
        if dep and not arr:
            mins = _minutes(rec.get("duration"))
            if mins:
                arr = dep + timedelta(minutes=mins)
        dep, arr, timed = leg_window(rec, kind == "flight", dep, arr)
        if not dep:
            continue
        travel_id = rec.get("travelId")
        ref = rec.get("id")
        span = f"{_local_label(dep, ftz)[11:]}–{_local_label(arr, ttz)[11:]}" if arr else None
        if arr and dep <= moment <= arr and fc and tc:
            frac = (moment - dep).total_seconds() / max(1.0, (arr - dep).total_seconds())
            what = t("w samolocie") if kind == "flight" else t("w drodze")
            if timed:
                pos = _at_time(timed, moment)
                detail = t("{what}, {pct}% trasy (wg czasu w śladzie)", what=what, pct=round(frac * 100))
                score = 0.95
            else:
                track = (_load_flight_gps(rec) if kind == "flight" else _load_transport_gps(rec)) or []
                pos = _along(track, frac) if len(track) >= 2 else (_great_circle(fc, tc, frac) if kind == "flight" else _along([fc, tc], frac))
                detail = t("{what}, {pct}% trasy (wg śladu GPX)" if len(track) >= 2 else "{what}, {pct}% trasy (szacunek po linii)",
                           what=what, pct=round(frac * 100))
                score = 0.9 if len(track) >= 2 else 0.75
            h = _hint(kind, title, pos, moment, moment, tz=ftz, detail=detail,
                      travel_id=travel_id, ref=ref, score=score, span=span)
            if h:
                out.append(h)
            continue
        # just before departure / just after arrival → at the station or airport
        if fc and abs(dep - moment) <= WINDOW:
            d = (dep - moment).total_seconds() / 60
            h = _hint(kind, f"Odjazd: {title}", fc, dep, moment, tz=ftz, detail=sub,
                      travel_id=travel_id, ref=ref, score=0.55 * _closeness(d, 60) + 0.2, span=span)
            if h:
                out.append(h)
        if arr and tc and abs(arr - moment) <= WINDOW:
            d = (arr - moment).total_seconds() / 60
            h = _hint(kind, f"Przyjazd: {title}", tc, arr, moment, tz=ttz, detail=sub,
                      travel_id=travel_id, ref=ref, score=0.55 * _closeness(d, 60) + 0.2, span=span)
            if h:
                out.append(h)
    return out


def _stay_hints(ds, moment: datetime) -> List[Dict[str, Any]]:
    out = []
    for travel in ds.travels:
        for i, acc in enumerate(travel.get("accommodation") or []):
            c = _as_coord(acc.get("coordinates"))
            if not c:
                continue
            tz = acc.get("timezone") or _tz_for(c)
            cin = to_utc(_parse_naive(acc.get("checkIn")), tz)
            cout = to_utc(_parse_naive(acc.get("checkOut")), tz)
            if not cin or not cout:
                continue
            # date-only check-in/out → the whole first/last day counts
            if len(acc.get("checkOut") or "") <= 10:
                cout += timedelta(hours=12)
            if not (cin - timedelta(hours=2) <= moment <= cout + timedelta(hours=2)):
                continue
            local_h = moment.astimezone(_zone(tz) or ZoneInfo(home_timezone())).hour
            night = local_h >= 21 or local_h < 8
            h = _hint("stay", acc.get("name") or acc.get("city") or "Nocleg", c, None, moment, tz=tz,
                      detail=("noc — prawdopodobnie na miejscu" if night else "pobyt w tym czasie") + (f" · {acc.get('city')}" if acc.get("city") else ""),
                      travel_id=travel.get("id"), ref=f"{travel.get('id')}#{i}",
                      score=0.7 if night else 0.4,
                      span=f"{(acc.get('checkIn') or '')[:10]} – {(acc.get('checkOut') or '')[:10]}")
            if h:
                out.append(h)
    return out


def _event_hints(ds, moment: datetime) -> List[Dict[str, Any]]:
    out = []

    def consider(kind: str, rec: dict, travel_id: Optional[str], ref: Optional[str]):
        c = _as_coord(rec.get("coordinates"))
        if not c:
            return
        tz = rec.get("timezone") or _tz_for(c)
        date = rec.get("date") or ""
        time = rec.get("time") or ""
        raw = f"{date[:10]}T{time}" if time and len(date) >= 10 else date
        local = _parse_naive(raw)
        if not local:
            return
        day_only = len(raw) < 16
        if day_only:
            local = local.replace(hour=12)
        at = to_utc(local, tz)
        if not at:
            return
        limit = timedelta(hours=14) if day_only else WINDOW
        if abs(at - moment) > limit:
            return
        d = (at - moment).total_seconds() / 60
        title = rec.get("name") or rec.get("description") or KIND_LABEL[kind]
        detail = " · ".join(x for x in (rec.get("location") or rec.get("address"), rec.get("shop")) if x)
        h = _hint(kind, str(title)[:90], c, None if day_only else at, moment, tz=tz, detail=detail,
                  travel_id=travel_id, ref=ref, score=(0.25 if day_only else 0.65 * _closeness(d) + 0.15))
        if h:
            if day_only:
                h["at"] = date[:10]
            out.append(h)

    for item in ds.expense_items:
        kind = "activity" if item.get("kind") == "activity" else "purchase"
        consider(kind, item, item.get("travelId"), item.get("id"))
    for travel in ds.travels:
        for i, ev in enumerate(travel.get("timeline") or []):
            consider("timeline", ev, travel.get("id"), f"{travel.get('id')}@{i}")
    return out


def _geotagged_near(user_id: int, ds, moment: datetime, window: timedelta, exclude: set) -> List[Tuple[datetime, dict, str]]:
    """Geotagged photos (uploads and NAS) within `window` of `moment`, closest first.

    Each frame's moment comes from ``photo_moment`` — the time the server already
    worked out (NAS ``taken_at``/``datePl`` is Polish time, uploads carry their
    clock zone) — never from the raw EXIF string, so a frame shot abroad is
    compared by the same UTC instant as everywhere else.
    """
    from . import library_service as lib

    cands: List[Tuple[datetime, dict, str]] = []
    for p in ds.photos:
        if p.get("id") in exclude or not p.get("coordinates"):
            continue
        at, day_only, tz = photo_moment(p)
        if at and not day_only and abs(at - moment) <= window:
            cands.append((at, p, tz))
    if modules.is_active("library"):  # frames of a switched-off module stay out
        # `taken_at` is Polish wall time for every NAS frame (library_service.local_to_polish)
        lo = (moment - window).astimezone(ZoneInfo(home_timezone())).strftime("%Y-%m-%dT%H:%M:%S")
        hi = (moment + window).astimezone(ZoneInfo(home_timezone())).strftime("%Y-%m-%dT%H:%M:%S")
        with db() as c:
            rows = c.execute(
                "SELECT * FROM library_items WHERE user_id=? AND hidden=0 AND travel_id IS NOT NULL AND lat IS NOT NULL AND taken_at BETWEEN ? AND ?",
                (user_id, lo, hi),
            ).fetchall()
        for r in rows:
            item = lib._row_to_item(r, user_id)
            if item["id"] in exclude:
                continue
            at, day_only, tz = photo_moment(item)
            if at and not day_only and abs(at - moment) <= window:
                cands.append((at, item, tz))
    cands.sort(key=lambda x: abs(x[0] - moment))
    return cands


def _photo_hints(user_id: int, ds, moment: datetime, exclude: set) -> List[Dict[str, Any]]:
    """Geotagged photos (uploads and NAS) close in time — the strongest hint after the recorder."""
    out: List[Dict[str, Any]] = []
    for at, p, tz in _geotagged_near(user_id, ds, moment, WINDOW, exclude)[:40]:
        c = _as_coord(p.get("coordinates"))
        place_tz = _tz_for(c) or tz
        d = (at - moment).total_seconds() / 60
        manual = p.get("gpsSource") == "manual"
        h = _hint("photo", p.get("location") or p.get("filename") or t("Zdjęcie"), c, at, moment, tz=place_tz,
                  detail=t("lokalizacja ustawiona ręcznie · {file}" if manual else "GPS z pliku · {file}", file=p.get("filename") or ""),
                  travel_id=p.get("travelId"), ref=p.get("id"),
                  score=(0.55 if manual else 0.7) * _closeness(d, 45) + 0.2)
        if h:
            h["thumbnailPath"] = p.get("thumbnailPath")
            out.append(h)
    return out


def _dedupe(hints: List[Dict[str, Any]], radius_km: float = 0.15) -> List[Dict[str, Any]]:
    """Several photos from one spot become one hint (the closest in time, with a count)."""
    kept: List[Dict[str, Any]] = []
    for h in sorted(hints, key=lambda x: -x["score"]):
        twin = next((k for k in kept if k["kind"] == h["kind"] and _km(k["coordinates"], h["coordinates"]) <= radius_km), None)
        if twin and h["kind"] in ("photo", "recorder"):
            twin["count"] = twin.get("count", 1) + 1
            continue
        kept.append(h)
    return kept


# ── public ─────────────────────────────────────────────────────────────────────

def location_hints(user_id: int, ds, photos: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Hints for a selection of photos (uploads and/or NAS items).

    The selection's moment is the median of its photos' UTC times, so a burst
    of frames from one walk gets one ranked list. Each photo is also returned
    with its own time in both clocks so the UI can show "18:42 czasu
    polskiego = 23:42 na miejscu".
    """
    ids = {p.get("id") for p in photos}
    timed: List[Tuple[datetime, bool, Dict[str, Any], str]] = []
    per_photo = []
    for p in photos:
        at, day_only, tz = photo_moment(p)
        per_photo.append({
            "id": p.get("id"),
            "filename": p.get("filename"),
            "source": p.get("source") or "upload",
            "clock": tz,
            "cameraTime": (p.get("datePl") or p.get("date") or "")[:19] if p.get("source") == "library" else (f"{(p.get('date') or '')[:10]}T{p.get('time')}" if p.get("time") else p.get("date")),
            "utc": at.strftime("%Y-%m-%dT%H:%M:%SZ") if at else None,
            "dayOnly": day_only,
        })
        if at:
            timed.append((at, day_only, p, tz))
    if not timed:
        return {"moment": None, "photos": per_photo, "hints": [], "note": "Zaznaczone zdjęcia nie mają daty — nie ma do czego dopasować podpowiedzi."}

    timed.sort(key=lambda x: x[0])
    exact = [t for t in timed if not t[1]] or timed
    moment = exact[len(exact) // 2][0]
    day_only = not [t for t in timed if not t[1]]
    spread = (exact[-1][0] - exact[0][0]).total_seconds() / 60 if len(exact) > 1 else 0

    hints: List[Dict[str, Any]] = []
    hints += _recorder_hints(user_id, moment)
    hints += _transport_hints(ds, moment)
    hints += _stay_hints(ds, moment)
    hints += _event_hints(ds, moment)
    hints += _photo_hints(user_id, ds, moment, ids)
    if day_only:
        # only the day is known: times mean little, keep the order by kind weight
        for h in hints:
            h["score"] = round(h["score"] * 0.6, 3)
    hints = _dedupe(hints)
    hints.sort(key=lambda h: -h["score"])

    # where the hints place the moment (local zone of the best hint)
    best_tz = hints[0]["timezone"] if hints and hints[0].get("timezone") else None
    return {
        "moment": {
            "utc": moment.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "camera": _local_label(moment, home_timezone()),
            "cameraZone": home_timezone(),
            "local": _local_label(moment, best_tz) if best_tz else None,
            "localZone": best_tz,
            "dayOnly": day_only,
            "spreadMinutes": round(spread),
        },
        "photos": per_photo,
        "hints": hints[:30],
    }


def nearby_gps_photos(user_id: int, ds, photo: Dict[str, Any], minutes: int = 30, limit: int = 24) -> Dict[str, Any]:
    """Photos that already have a place, taken up to `minutes` before or after
    this one — every frame on its own (no grouping by spot), closest first.

    Both sides use the moment the server computed (``photo_moment``), so the
    deltas are real elapsed minutes even when the camera kept Polish time abroad.
    """
    moment, day_only, _ = photo_moment(photo)
    if not moment or day_only:
        return {"moment": None, "minutes": minutes, "photos": [], "dayOnly": day_only}
    out = []
    for at, p, tz in _geotagged_near(user_id, ds, moment, timedelta(minutes=minutes), {photo.get("id")})[:limit]:
        c = _as_coord(p.get("coordinates"))
        if not c:
            continue
        place_tz = _tz_for(c) or tz
        out.append({
            "id": p.get("id"),
            "source": p.get("source") or "upload",
            "filename": p.get("filename"),
            "location": p.get("location"),
            "coordinates": [round(c[0], 6), round(c[1], 6)],
            "gpsSource": p.get("gpsSource") or ("exif" if p.get("source") == "library" else None),
            "at": _local_label(at, place_tz),
            "timezone": place_tz,
            "deltaMinutes": round((at - moment).total_seconds() / 60),
            "thumbnailPath": p.get("thumbnailPath"),
            "travelId": p.get("travelId"),
        })
    return {"moment": moment.strftime("%Y-%m-%dT%H:%M:%SZ"), "minutes": minutes, "photos": out, "dayOnly": False}
