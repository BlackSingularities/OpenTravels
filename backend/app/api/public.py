from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException

from ..database import db
from ..services.data_service import get_data_service
from ..services.timeline_builder import build_timeline
from ..services.expense_aggregator import build_all_expenses
from .travels import _add_pln, _resolve_legacy_gpx
from .transport import _add_car_pln
from .accommodations import _normalize_accommodation

router = APIRouter(prefix="/api/public", tags=["public"])


def _resolve_token(token: str) -> tuple[str, int]:
    """Zwraca (travel_id, user_id) lub rzuca 404/410."""
    with db() as conn:
        row = conn.execute(
            "SELECT travel_id, user_id, expires_at FROM share_tokens WHERE token = ?",
            (token,),
        ).fetchone()
    if not row:
        raise HTTPException(404, "Link nie istnieje lub wygasł")
    expires_at = row["expires_at"]
    if expires_at:
        exp = datetime.fromisoformat(expires_at.replace("Z", "+00:00"))
        if datetime.now(timezone.utc) > exp:
            raise HTTPException(410, "Link wygasł")
    return row["travel_id"], row["user_id"]


@router.get("/travel/{token}")
async def get_public_travel(token: str):
    travel_id, user_id = _resolve_token(token)
    travel = get_data_service(user_id).get_travel_by_id(travel_id)
    if not travel:
        raise HTTPException(404, "Travel not found")
    return travel


@router.get("/travel/{token}/photos")
async def get_public_photos(token: str):
    travel_id, user_id = _resolve_token(token)
    return get_data_service(user_id).get_photos_by_travel_id(travel_id)


@router.get("/travel/{token}/timeline")
async def get_public_timeline(token: str):
    travel_id, user_id = _resolve_token(token)
    ds = get_data_service(user_id)
    travel = ds.get_travel_by_id(travel_id)
    if not travel:
        raise HTTPException(404)
    return build_timeline(
        travel,
        ds.get_flights_by_travel_id(travel_id),
        ds.get_car_trips_by_travel_id(travel_id),
        ds.get_other_transports_by_travel_id(travel_id),
    )


@router.get("/travel/{token}/transport")
async def get_public_transport(token: str):
    travel_id, user_id = _resolve_token(token)
    ds = get_data_service(user_id)
    return {
        "flights": [_add_pln(_resolve_legacy_gpx(f)) for f in ds.get_flights_by_travel_id(travel_id)],
        "carTrips": [_add_car_pln(_resolve_legacy_gpx(t)) for t in ds.get_car_trips_by_travel_id(travel_id)],
        "other": [_add_pln(_resolve_legacy_gpx(t)) for t in ds.get_other_transports_by_travel_id(travel_id)],
    }


@router.get("/travel/{token}/expenses")
async def get_public_expenses(token: str):
    travel_id, user_id = _resolve_token(token)
    ds = get_data_service(user_id)
    travel = ds.get_travel_by_id(travel_id)
    if not travel:
        raise HTTPException(404)
    return build_all_expenses(
        [travel],
        ds.get_flights_by_travel_id(travel_id),
        ds.get_car_trips_by_travel_id(travel_id),
        ds.get_other_transports_by_travel_id(travel_id),
        ds.get_souvenirs_by_travel_id(travel_id),
    )


@router.get("/travel/{token}/souvenirs")
async def get_public_souvenirs(token: str):
    travel_id, user_id = _resolve_token(token)
    ds = get_data_service(user_id)
    return [_add_pln(s, date_key="date") for s in ds.get_souvenirs_by_travel_id(travel_id)]


@router.get("/travel/{token}/accommodations")
async def get_public_accommodations(token: str):
    travel_id, user_id = _resolve_token(token)
    ds = get_data_service(user_id)
    travel = ds.get_travel_by_id(travel_id)
    if not travel:
        raise HTTPException(404)
    return [
        _add_pln(
            _normalize_accommodation({
                **acc,
                "travelId": travel_id,
                "travelName": travel["name"],
                "travelCountries": travel.get("countries", []),
            }),
            date_key="checkIn",
        )
        for acc in travel.get("accommodation", [])
    ]
