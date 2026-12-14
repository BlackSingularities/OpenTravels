from typing import Optional

from fastapi import APIRouter, Depends, Query

from ..dependencies import get_current_user
from ..services.user_service import User
from ..services.data_service import get_data_service
from ..services.statistics_service import calculate_statistics, calculate_airport_statistics, calculate_transport_statistics

router = APIRouter(prefix="/api/statistics", tags=["statistics"])


def _record_year(rec: dict) -> str:
    for key in ("departureTime", "date", "startDate"):
        v = rec.get(key)
        if isinstance(v, str) and len(v) >= 4:
            return v[:4]
    return ""


def _scoped(ds, year: Optional[int], travel: Optional[str]) -> dict:
    """The data the statistics are counted from: everything, one year (trips that
    start in it, and records of no trip dated in it) or one trip."""
    travels = ds.travels
    if travel:
        travels = [t for t in travels if t.get("id") == travel]
    elif year:
        travels = [t for t in travels if str(t.get("startDate") or "")[:4] == str(year)]
    ids = {t.get("id") for t in travels}
    scoped = bool(travel or year)

    def keep(rec: dict) -> bool:
        if not scoped:
            return True
        tid = rec.get("travelId")
        if tid:
            return tid in ids
        return bool(year) and not travel and _record_year(rec) == str(year)

    return {
        "travels": travels,
        "flights": [r for r in ds.flights if keep(r)],
        "car_trips": [r for r in ds.car_trips if keep(r)],
        "other_transports": [r for r in ds.other_transports if keep(r)],
        "expense_items": [r for r in ds.expense_items if keep(r)],
        "photos": [r for r in ds.photos if keep(r)],
    }


@router.get("")
async def get_statistics(
    year: Optional[int] = Query(None, ge=1900, le=2200),
    travel: Optional[str] = None,
    current_user: User = Depends(get_current_user),
):
    s = _scoped(get_data_service(current_user.id), year, travel)
    return calculate_statistics(s["travels"], s["flights"], s["car_trips"], s["other_transports"], s["expense_items"], s["photos"])


@router.get("/airports")
async def get_airport_statistics(current_user: User = Depends(get_current_user)):
    return calculate_airport_statistics(get_data_service(current_user.id).flights)


@router.get("/transport")
async def get_transport_statistics(
    year: Optional[int] = Query(None, ge=1900, le=2200),
    travel: Optional[str] = None,
    current_user: User = Depends(get_current_user),
):
    s = _scoped(get_data_service(current_user.id), year, travel)
    return calculate_transport_statistics(s["flights"], s["car_trips"], s["other_transports"])
