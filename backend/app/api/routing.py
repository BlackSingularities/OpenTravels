"""Routing proxy for the in-tool GPX editor (GPX Studio).

Snaps a sequence of waypoints to real roads/paths via BRouter (the same engine
the app already uses for stored routes). Proxied server-side so the browser never
depends on brouter.de CORS, and so we can rate-limit and cache. On any failure the
frontend falls back to straight segments.
"""
import json
import time
import urllib.parse
import urllib.request
from threading import Lock

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from slowapi import Limiter
from slowapi.util import get_remote_address

from ..dependencies import get_current_user
from ..services.user_service import User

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
