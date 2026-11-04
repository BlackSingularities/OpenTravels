"""Splitting a raw GPS log into stays and movements — pure functions, no I/O.

Input is a list of points ``{"t": epoch seconds, "lat", "lon", "acc"?, "spd"?, "src"?}``
sorted by time. Output is an ordered list of segments:

* ``stay``  — the device sat inside a small radius for a while. Stays that cover
  the small hours (02:00–05:00 local) become *night* stays; night stays at the
  same place are grouped (``stayGroup``) so a 4-night hotel is one accommodation,
  and daytime returns to that place stay attached to it.
* ``visit`` — a daytime stay somewhere else (museum, restaurant, viewpoint).
* ``stop``  — a short stay below the visit threshold (traffic, waiting); kept so
  the timeline has no holes, but never proposed as a record by default.
* ``move``  — everything between two stays, split further where the speed
  profile changes (walk → car), and classified into a transport mode.

Phones are noisy: accuracy filtering, spike removal, gap handling (GPS off in a
plane, indoors) and merging of "left the hotel for five minutes" are all here so
the service layer only deals with clean segments.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Iterable, Optional

try:  # pragma: no cover - import guard
    from zoneinfo import ZoneInfo
except Exception:  # pragma: no cover
    ZoneInfo = None  # type: ignore


@dataclass
class Params:
    max_accuracy_m: float = 120.0       # device fixes worse than this are dropped
    stay_radius_m: float = 140.0        # a stay is a cluster within this radius…
    min_stay_s: float = 8 * 60          # …lasting at least this long
    visit_min_s: float = 12 * 60        # daytime stays shorter than this are "stops"
    merge_radius_m: float = 260.0       # consecutive stays this close collapse into one…
    merge_max_move_s: float = 12 * 60   # …when the movement between them is this short
    merge_max_move_m: float = 600.0     # …or this short in distance
    group_radius_m: float = 350.0       # night stays this close are the same accommodation
    min_move_m: float = 150.0           # movements shorter than this are noise
    mode_min_run_s: float = 4 * 60      # a speed-profile change must last this long to split
    night_from_h: int = 2
    night_to_h: int = 5
    min_night_stay_s: float = 3 * 3600
    spike_speed_ms: float = 340.0       # faster than an airliner → a bad fix


# ── geometry ────────────────────────────────────────────────────────────────

def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _d(a: dict, b: dict) -> float:
    return haversine_m(a["lat"], a["lon"], b["lat"], b["lon"])


def path_length_m(points: list[dict]) -> float:
    return sum(_d(points[i], points[i + 1]) for i in range(len(points) - 1))


# ── time zones ──────────────────────────────────────────────────────────────

_TZ_FINDER = None


def timezone_for(lat: float, lon: float) -> Optional[str]:
    global _TZ_FINDER
    try:
        if _TZ_FINDER is None:
            from timezonefinder import TimezoneFinder
            _TZ_FINDER = TimezoneFinder()
        return _TZ_FINDER.timezone_at(lat=lat, lng=lon)
    except Exception:
        return None


def to_local(t: float, tz: Optional[str], fallback_offset_min: Optional[int] = None) -> datetime:
    """Epoch seconds → naive local datetime (the app stores local wall-clock times)."""
    utc = datetime.fromtimestamp(t, tz=timezone.utc)
    if tz and ZoneInfo is not None:
        try:
            return utc.astimezone(ZoneInfo(tz)).replace(tzinfo=None)
        except Exception:
            pass
    if fallback_offset_min is not None:
        return (utc + timedelta(minutes=fallback_offset_min)).replace(tzinfo=None)
    return utc.replace(tzinfo=None)


# ── cleaning ────────────────────────────────────────────────────────────────

def clean_points(points: Iterable[dict], params: Params = Params()) -> list[dict]:
    """Drop inaccurate fixes, exact duplicates and single-point spikes."""
    pts = []
    last_t = None
    for p in sorted(points, key=lambda x: x["t"]):
        try:
            lat, lon = float(p["lat"]), float(p["lon"])
        except (KeyError, TypeError, ValueError):
            continue
        if not (-90 <= lat <= 90 and -180 <= lon <= 180) or (lat == 0 and lon == 0):
            continue
        acc = p.get("acc")
        imported = (p.get("src") or "device") != "device"
        if not imported and acc is not None and acc > params.max_accuracy_m:
            continue
        if last_t is not None and p["t"] == last_t:
            continue
        last_t = p["t"]
        pts.append({**p, "lat": lat, "lon": lon})

    # A spike is a fix far from both neighbours that would need an impossible speed.
    out: list[dict] = []
    for i, p in enumerate(pts):
        if 0 < i < len(pts) - 1:
            prev, nxt = out[-1] if out else pts[i - 1], pts[i + 1]
            dt1 = max(p["t"] - prev["t"], 1)
            dt2 = max(nxt["t"] - p["t"], 1)
            if _d(prev, p) / dt1 > params.spike_speed_ms and _d(p, nxt) / dt2 > params.spike_speed_ms \
                    and _d(prev, nxt) / max(nxt["t"] - prev["t"], 1) < params.spike_speed_ms:
                continue
        out.append(p)
    return out


# ── stays ───────────────────────────────────────────────────────────────────

def _detect_stays(pts: list[dict], params: Params) -> list[tuple[int, int]]:
    """Sequential stay-point detection with a running centroid. Returns index ranges."""
    stays: list[tuple[int, int]] = []
    n = len(pts)
    i = 0
    while i < n:
        sum_lat, sum_lon, count = pts[i]["lat"], pts[i]["lon"], 1
        j = i + 1
        while j < n:
            c = {"lat": sum_lat / count, "lon": sum_lon / count}
            if _d(c, pts[j]) > params.stay_radius_m:
                break
            sum_lat += pts[j]["lat"]
            sum_lon += pts[j]["lon"]
            count += 1
            j += 1
        if pts[j - 1]["t"] - pts[i]["t"] >= params.min_stay_s:
            stays.append((i, j - 1))
            i = j
        else:
            i += 1
    return stays


def _centroid(points: list[dict]) -> dict:
    return {
        "lat": sum(p["lat"] for p in points) / len(points),
        "lon": sum(p["lon"] for p in points) / len(points),
    }


def _merge_stays(pts: list[dict], stays: list[tuple[int, int]], params: Params) -> list[tuple[int, int]]:
    """Collapse stay → short excursion → same stay (popped out of the hotel)."""
    if not stays:
        return stays
    merged = [stays[0]]
    for s in stays[1:]:
        a = merged[-1]
        ca = _centroid(pts[a[0]:a[1] + 1])
        cb = _centroid(pts[s[0]:s[1] + 1])
        between = pts[a[1]:s[0] + 1]
        move_s = pts[s[0]]["t"] - pts[a[1]]["t"]
        move_m = path_length_m(between)
        if _d(ca, cb) <= params.merge_radius_m and (move_s <= params.merge_max_move_s or move_m <= params.merge_max_move_m):
            merged[-1] = (a[0], s[1])
        else:
            merged.append(s)
    return merged


# ── movement ────────────────────────────────────────────────────────────────

def _speeds_kmh(points: list[dict]) -> list[float]:
    """Point-to-point speeds. Device-reported speed wins when present (Doppler is better)."""
    out = []
    for i in range(1, len(points)):
        a, b = points[i - 1], points[i]
        dt = b["t"] - a["t"]
        if b.get("spd") is not None and (b.get("src") or "device") == "device" and dt <= 120:
            out.append(float(b["spd"]) * 3.6)
        elif 1 <= dt <= 600:
            out.append(_d(a, b) / dt * 3.6)
    return out


def _pct(values: list[float], q: float) -> float:
    if not values:
        return 0.0
    s = sorted(values)
    k = min(len(s) - 1, max(0, int(round(q * (len(s) - 1)))))
    return s[k]


def classify_mode(points: list[dict]) -> tuple[str, float]:
    """(mode, confidence) from the speed profile. Modes use the app's canonical slugs
    plus ``car`` and ``flight``; the AI pass may refine car → bus/taxi/train."""
    if len(points) < 2:
        return "other", 0.2
    dist = path_length_m(points)
    dur = max(points[-1]["t"] - points[0]["t"], 1)
    avg = dist / dur * 3.6
    speeds = _speeds_kmh(points)
    p85 = _pct(speeds, 0.85)
    med = _pct(speeds, 0.5)
    straight = haversine_m(points[0]["lat"], points[0]["lon"], points[-1]["lat"], points[-1]["lon"])
    srcs = {p.get("src") or "device" for p in points}

    # Airliners: either a sustained high speed or a long jump across a GPS gap.
    if avg > 170 or (straight > 80_000 and straight / dur * 3.6 > 160) or p85 > 300:
        return "flight", 0.9 if avg > 250 or "csv" in srcs else 0.7
    if p85 < 8.0 and avg < 7.0:
        return "walk", 0.85
    if p85 < 9.5 and avg < 6.0:
        return "walk", 0.7
    if p85 < 27 and med < 21 and avg < 20:
        return "bicycle", 0.4
    if p85 > 150 and avg > 80:
        return "train", 0.55
    return "car", 0.55 if p85 > 35 else 0.4


def _speed_class(kmh: float) -> str:
    if kmh < 7.5:
        return "slow"
    if kmh > 160:
        return "air"
    return "fast"


def _split_by_mode(points: list[dict], params: Params) -> list[list[dict]]:
    """Split one movement where the speed class changes for long enough (walk → car)."""
    if len(points) < 6:
        return [points]
    # Smooth over ~60 s so a red light doesn't look like walking.
    classes: list[str] = []
    for i in range(len(points)):
        t0 = points[i]["t"] - 30
        t1 = points[i]["t"] + 30
        window = [p for p in points[max(0, i - 30): i + 31] if t0 <= p["t"] <= t1]
        if len(window) >= 2:
            dist = path_length_m(window)
            dur = max(window[-1]["t"] - window[0]["t"], 1)
            classes.append(_speed_class(dist / dur * 3.6))
        else:
            classes.append(classes[-1] if classes else "fast")

    # Run-length encode, then absorb runs shorter than mode_min_run_s.
    runs: list[list] = []  # [class, start_idx, end_idx]
    for i, c in enumerate(classes):
        if runs and runs[-1][0] == c:
            runs[-1][2] = i
        else:
            runs.append([c, i, i])
    changed = True
    while changed and len(runs) > 1:
        changed = False
        for k, r in enumerate(runs):
            dur = points[r[2]]["t"] - points[r[1]]["t"]
            if dur < params.mode_min_run_s:
                # Merge into the longer neighbour.
                left = runs[k - 1] if k > 0 else None
                right = runs[k + 1] if k + 1 < len(runs) else None
                target = left if (left and (not right or (points[left[2]]["t"] - points[left[1]]["t"]) >= (points[right[2]]["t"] - points[right[1]]["t"]))) else right
                if target is left and left:
                    left[2] = r[2]
                elif right:
                    right[1] = r[1]
                runs.pop(k)
                # Re-join neighbours that now share a class.
                joined: list[list] = []
                for rr in runs:
                    if joined and joined[-1][0] == rr[0]:
                        joined[-1][2] = rr[2]
                    else:
                        joined.append(rr)
                runs = joined
                changed = True
                break
    if len(runs) <= 1:
        return [points]
    # Boundary points belong to both sides so the chain stays continuous.
    return [points[r[1]: r[2] + 1] if k == 0 else points[r[1] - 1: r[2] + 1] for k, r in enumerate(runs)]


# ── assembly ────────────────────────────────────────────────────────────────

@dataclass
class _Seg:
    kind: str
    points: list[dict] = field(default_factory=list)


def _is_night(start_local: datetime, end_local: datetime, params: Params) -> bool:
    day = start_local.date() - timedelta(days=1)
    while day <= end_local.date():
        lo = datetime.combine(day, datetime.min.time()) + timedelta(hours=params.night_from_h)
        hi = datetime.combine(day, datetime.min.time()) + timedelta(hours=params.night_to_h)
        if start_local <= hi and end_local >= lo:
            return True
        day += timedelta(days=1)
    return False


def _fmt_local(dt: datetime) -> str:
    return dt.strftime("%Y-%m-%dT%H:%M")


def segment_track(points: Iterable[dict], params: Params = Params()) -> list[dict]:
    pts = clean_points(points, params)
    if len(pts) < 2:
        return []
    stays = _merge_stays(pts, _detect_stays(pts, params), params)

    raw: list[_Seg] = []
    cursor = 0
    for a, b in stays:
        if a > cursor:
            raw.append(_Seg("move", pts[cursor:a + 1] if cursor == 0 else pts[cursor - 1:a + 1]))
        raw.append(_Seg("stay", pts[a:b + 1]))
        cursor = b + 1
    if cursor < len(pts):
        raw.append(_Seg("move", pts[max(cursor - 1, 0):]))

    segments: list[dict] = []
    for seg in raw:
        if seg.kind == "move":
            if len(seg.points) < 2 or path_length_m(seg.points) < params.min_move_m:
                continue
            for part in _split_by_mode(seg.points, params):
                if len(part) >= 2 and path_length_m(part) >= params.min_move_m:
                    segments.append(_describe_move(part))
        else:
            segments.append(_describe_stay(seg.points, params))

    _group_night_stays(segments, params)
    for i, s in enumerate(segments):
        s["index"] = i
    return segments


def _local_pair(t0: float, t1: float, lat: float, lon: float, offset: Optional[int]):
    tz = timezone_for(lat, lon)
    return tz, to_local(t0, tz, offset), to_local(t1, tz, offset)


def _describe_stay(points: list[dict], params: Params) -> dict:
    c = _centroid(points)
    radius = max((_d(c, p) for p in points), default=0.0)
    t0, t1 = points[0]["t"], points[-1]["t"]
    tz, l0, l1 = _local_pair(t0, t1, c["lat"], c["lon"], points[0].get("o"))
    duration = t1 - t0
    night = duration >= params.min_night_stay_s and _is_night(l0, l1, params)
    kind = "stay" if night else ("visit" if duration >= params.visit_min_s else "stop")
    return {
        "kind": kind,
        "night": night,
        "start": t0,
        "end": t1,
        "startLocal": _fmt_local(l0),
        "endLocal": _fmt_local(l1),
        "tz": tz,
        "center": [round(c["lat"], 6), round(c["lon"], 6)],
        "radiusM": round(radius),
        "durationMin": round(duration / 60),
        "pointCount": len(points),
    }


def _describe_move(points: list[dict]) -> dict:
    mode, confidence = classify_mode(points)
    dist = path_length_m(points)
    dur = max(points[-1]["t"] - points[0]["t"], 1)
    speeds = _speeds_kmh(points)
    a, b = points[0], points[-1]
    tz_a = timezone_for(a["lat"], a["lon"])
    tz_b = timezone_for(b["lat"], b["lon"])
    return {
        "kind": "move",
        "mode": mode,
        "modeConfidence": round(confidence, 2),
        "start": a["t"],
        "end": b["t"],
        "startLocal": _fmt_local(to_local(a["t"], tz_a, a.get("o"))),
        "endLocal": _fmt_local(to_local(b["t"], tz_b, b.get("o"))),
        "tz": tz_a,
        "tzEnd": tz_b,
        "fromCoord": [round(a["lat"], 6), round(a["lon"], 6)],
        "toCoord": [round(b["lat"], 6), round(b["lon"], 6)],
        "distanceKm": round(dist / 1000, 2),
        "durationMin": round(dur / 60),
        "avgKmh": round(dist / dur * 3.6, 1),
        "p85Kmh": round(_pct(speeds, 0.85), 1),
        "maxKmh": round(max(speeds) if speeds else 0.0, 1),
        "pointCount": len(points),
        "sources": sorted({p.get("src") or "device" for p in points}),
    }


def _group_night_stays(segments: list[dict], params: Params) -> None:
    """Give night stays at one place a shared ``stayGroup``; daytime stays at that
    place join the group too (back at the hotel for the afternoon is not a visit)."""
    groups: list[dict] = []  # {"id", "center"}
    for s in segments:
        if s["kind"] != "stay":
            continue
        for g in groups:
            if haversine_m(g["center"][0], g["center"][1], s["center"][0], s["center"][1]) <= params.group_radius_m:
                s["stayGroup"] = g["id"]
                break
        else:
            gid = f"g{len(groups) + 1}"
            groups.append({"id": gid, "center": s["center"]})
            s["stayGroup"] = gid
    for s in segments:
        if s["kind"] in ("visit", "stop"):
            for g in groups:
                if haversine_m(g["center"][0], g["center"][1], s["center"][0], s["center"][1]) <= params.group_radius_m:
                    s["kind"] = "stay"
                    s["stayGroup"] = g["id"]
                    break


def points_between(points: list[dict], t0: float, t1: float) -> list[dict]:
    return [p for p in points if t0 <= p["t"] <= t1]


def nearest_point(points: list[dict], t: float, max_gap_s: float = 15 * 60) -> Optional[dict]:
    """Closest fix in time (binary search), or None when the gap is too large."""
    if not points:
        return None
    lo, hi = 0, len(points) - 1
    while lo < hi:
        mid = (lo + hi) // 2
        if points[mid]["t"] < t:
            lo = mid + 1
        else:
            hi = mid
    best = min((points[k] for k in (lo - 1, lo) if 0 <= k < len(points)), key=lambda p: abs(p["t"] - t))
    return best if abs(best["t"] - t) <= max_gap_s else None
