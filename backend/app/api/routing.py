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
import time
from threading import Lock
from typing import Any, Dict

from fastapi import APIRouter, Body, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from slowapi import Limiter
from slowapi.util import get_remote_address
from starlette.concurrency import run_in_threadpool

from ..config import settings

from ..dependencies import get_current_user, get_writable_user
from ..services import editor_service, routing_service
from ..services.user_service import User, get_effective_user_id

router = APIRouter(prefix="/api/routing", tags=["routing"])
# Proxies BRouter — cap per-IP so a client can't get the app's IP throttled/banned.
limiter = Limiter(key_func=get_remote_address)

_RATE_LIMIT = 1.0
_lock = Lock()
_last_request = 0.0
_cache: dict[str, dict] = {}
_CACHE_MAX = 2000


class RouteRequest(BaseModel):
    # driving | walking | cycling | rail — see routing_service.STUDIO_PROFILES
    profile: str = Field(default="driving")
    # points as [lat, lng] pairs (map order); at least 2
    points: list[list[float]] = Field(..., min_length=2, max_length=100)


def _studio_route(mode: str, points: list) -> dict:
    """Same engine as the route finder: the configurable BRouter (public or self-hosted)."""
    global _last_request
    with _lock:
        # the public instance asks for ≤ 1 request/s; a self-hosted one does not care
        if "brouter.de" in settings.brouter_url:
            elapsed = time.monotonic() - _last_request
            if elapsed < _RATE_LIMIT:
                time.sleep(_RATE_LIMIT - elapsed)
        try:
            return routing_service.find_route(mode, points)
        finally:
            _last_request = time.monotonic()


@router.post("/route")
@limiter.limit("60/minute")
async def route(request: Request, req: RouteRequest, current_user: User = Depends(get_current_user)):
    """Snap one segment (or a few waypoints) to roads / paths / rails for GPX Studio.

    Never fails hard: on an engine error it answers `snapped: false` with the
    reason, and the studio keeps a straight segment there.
    """
    mode = routing_service.STUDIO_PROFILES.get(req.profile, "car")
    try:
        cache_key = f"{mode}:" + "|".join(f"{p[1]:.5f},{p[0]:.5f}" for p in req.points)
    except (IndexError, TypeError):
        raise HTTPException(400, "Nieprawidłowe punkty trasy")
    if cache_key in _cache:
        return _cache[cache_key]
    result = {"geometry": [], "elevation": None, "distanceKm": None, "durationMin": None,
              "ascentM": None, "snapped": False, "error": None}
    try:
        result.update(await run_in_threadpool(_studio_route, mode, req.points))
        result["snapped"] = len(result["geometry"]) >= 2
    except (ValueError, RuntimeError) as exc:
        result["error"] = str(exc)
    if result["snapped"]:
        if len(_cache) >= _CACHE_MAX:
            _cache.pop(next(iter(_cache)))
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
