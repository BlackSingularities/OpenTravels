"""Routing endpoints (all under /api/routing), backed by BRouter.

Two related features share this router:

1. **GPX Studio proxy** (`POST /route`) — snaps a sequence of waypoints to real
   roads/paths for the in-tool GPX editor. Proxied server-side so the browser never
   depends on brouter.de CORS, rate-limited and cached. On any failure the frontend
   falls back to straight segments.

2. **Route finder** (`/modes`, `/preview`, `/gpx/{transport_type}/{item_id}`) —
   computes a route between a transport record's endpoints (car / train / metro /
   bike) and can save it as the record's GPX track. See services/routing_service.py.
"""
import json
import time
import urllib.parse
import urllib.request
from threading import Lock
from typing import Any, Dict

from fastapi import APIRouter, Body, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from slowapi import Limiter
from slowapi.util import get_remote_address

from ..dependencies import get_current_user, get_writable_user
from ..services import editor_service, routing_service
from ..services.user_service import User, get_effective_user_id

router = APIRouter(prefix="/api/routing", tags=["routing"])
# Proxies BRouter — cap per-IP so a client can't get the app's IP throttled/banned.
limiter = Limiter(key_func=get_remote_address)

_BROUTER_URL = "https://brouter.de/brouter"
# UI profile → BRouter profile
_PROFILES = {
    "driving": "car-fast",
    "cycling": "trekking",
    "walking": "hiking-beta",
}
_RATE_LIMIT = 1.0
_lock = Lock()
_last_request = 0.0
_cache: dict[str, dict] = {}


class RouteRequest(BaseModel):
    profile: str = Field(default="driving")
    # points as [lat, lng] pairs (map order); at least 2
    points: list[list[float]] = Field(..., min_length=2, max_length=100)


def _rate_limited_get(url: str):
    global _last_request
    with _lock:
        elapsed = time.monotonic() - _last_request
        if elapsed < _RATE_LIMIT:
            time.sleep(_RATE_LIMIT - elapsed)
        req = urllib.request.Request(url, headers={"User-Agent": "Travels2.0/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=12) as resp:
                return json.loads(resp.read().decode())
        except Exception:
            return None
        finally:
            _last_request = time.monotonic()


@router.post("/route")
@limiter.limit("30/minute")
async def route(request: Request, req: RouteRequest, current_user: User = Depends(get_current_user)):
    brouter_profile = _PROFILES.get(req.profile, "car-fast")
    # BRouter expects lon,lat pairs joined by "|"
    try:
        lonlats = "|".join(f"{p[1]:.6f},{p[0]:.6f}" for p in req.points)
    except (IndexError, TypeError):
        raise HTTPException(400, "Nieprawidłowe punkty trasy")

    cache_key = f"{brouter_profile}:{lonlats}"
    if cache_key in _cache:
        return _cache[cache_key]

    params = urllib.parse.urlencode({
        "lonlats": lonlats,
        "profile": brouter_profile,
        "alternativeidx": 0,
        "format": "geojson",
    })
    data = _rate_limited_get(f"{_BROUTER_URL}?{params}")

    result = {"geometry": [], "distanceKm": None, "durationMin": None, "snapped": False}
    try:
        feature = (data or {}).get("features", [{}])[0]
        coords = feature.get("geometry", {}).get("coordinates", [])
        # geojson is [lon, lat] → return [lat, lng] for Leaflet
        result["geometry"] = [[c[1], c[0]] for c in coords if len(c) >= 2]
        props = feature.get("properties", {})
        track_len = props.get("track-length")
        total_time = props.get("total-time")
        if track_len is not None:
            result["distanceKm"] = round(float(track_len) / 1000, 2)
        if total_time is not None:
            result["durationMin"] = round(float(total_time) / 60)
        result["snapped"] = len(result["geometry"]) >= 2
    except (KeyError, IndexError, TypeError, ValueError):
        pass

    if result["snapped"]:
        _cache[cache_key] = result
    return result


# ---------------------------------------------------------------------------
# Route finder (car / train / metro / bike → GPX on a transport record)
# ---------------------------------------------------------------------------
_VALID_TRANSPORT = {"flight", "car_trip", "other_transport"}


def _extract(body: Dict[str, Any]):
    mode = str(body.get("mode") or "").strip()
    points = body.get("points") or []
    if not isinstance(points, list):
        raise HTTPException(400, "Pole 'points' musi być listą punktów [lat, lon].")
    return mode, points


def _run_route(mode: str, points: list) -> dict:
    try:
        return routing_service.find_route(mode, points)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    except RuntimeError as exc:
        raise HTTPException(502, str(exc))


@router.get("/modes")
async def routing_modes(_: User = Depends(get_current_user)):
    return {"modes": sorted(routing_service.MODE_PROFILES.keys())}


@router.post("/preview")
async def routing_preview(
    body: Dict[str, Any] = Body(default={}),
    _: User = Depends(get_current_user),
):
    """Compute a route geometry for a set of waypoints, without saving anything."""
    mode, points = _extract(body)
    return _run_route(mode, points)


@router.post("/gpx/{transport_type}/{item_id}")
async def routing_save_gpx(
    transport_type: str,
    item_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_writable_user),
):
    """Compute a route and attach it to a transport record as a GPX track."""
    if transport_type not in _VALID_TRANSPORT:
        raise HTTPException(400, "Nieprawidłowy typ transportu.")
    mode, points = _extract(body)
    route = _run_route(mode, points)
    gpx_bytes = routing_service.build_gpx(route["geometry"], f"Trasa ({mode})")
    result = editor_service.upload_gpx(
        get_effective_user_id(current_user.id),
        transport_type,
        item_id,
        gpx_bytes,
        f"route_{mode}.gpx",
    )
    if result is None:
        raise HTTPException(404, "Nie znaleziono rekordu transportu.")
    return {"url": result["url"], "stats": result["stats"], "distanceKm": route["distanceKm"], "ok": True}
