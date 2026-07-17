"""Geocoding proxy — keeps all Nominatim traffic server-side.

The frontend LocationPicker used to call nominatim.openstreetmap.org directly,
which violates their usage policy (browser User-Agent is ignored, every user
shares the same rate limit, no caching). These endpoints route through
``geocoding_service`` which sends one identified User-Agent, rate-limits to
1 req/s across the whole app, and caches results on disk.
"""
from fastapi import APIRouter, Depends, Query, Request
from slowapi import Limiter
from slowapi.util import get_remote_address

from ..dependencies import get_current_user
from ..services.user_service import User
from ..services.geocoding_service import geocoding_service

router = APIRouter(prefix="/api/geocode", tags=["geocode"])
# Proxies Nominatim — cap per-IP so a client can't get the app's IP throttled/banned.
limiter = Limiter(key_func=get_remote_address)


@router.get("/search")
@limiter.limit("40/minute")
async def geocode_search(
    request: Request,
    q: str = Query(..., min_length=1, max_length=200),
    limit: int = Query(5, ge=1, le=10),
    current_user: User = Depends(get_current_user),
):
    return geocoding_service.search(q, limit)


@router.get("/reverse")
@limiter.limit("40/minute")
async def geocode_reverse(
    request: Request,
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    current_user: User = Depends(get_current_user),
):
    return {"display_name": geocoding_service.reverse(lat, lon)}
