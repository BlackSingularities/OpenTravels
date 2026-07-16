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


def _is_pdf_path(path) -> bool:
    if not isinstance(path, str) or not path:
        return False
    return path.split("?")[0].strip().lower().endswith(".pdf")


def _strip_pdf_photos(photos) -> list:
    """Removes any photo whose file is a PDF — public share links never expose PDF attachments."""
    if not isinstance(photos, list):
        return []
    return [
        p for p in photos
        if not (_is_pdf_path(p) if isinstance(p, str) else (
            isinstance(p, dict) and (
                _is_pdf_path(p.get("imagePath")) or _is_pdf_path(p.get("thumbnailPath"))
                or _is_pdf_path(p.get("url")) or _is_pdf_path(p.get("filename"))
            )
        ))
    ]


def _strip_pdf_tickets(item: dict) -> dict:
    """Removes any PDF ticket/document references — public share links never expose PDF attachments."""
    result = dict(item)
    tf = result.get("ticketFile")
    if isinstance(tf, list):
        result["ticketFile"] = [t for t in tf if not _is_pdf_path(t)]
    elif _is_pdf_path(tf):
        result["ticketFile"] = None
    tu = result.get("ticketUrls")
    if isinstance(tu, list):
        result["ticketUrls"] = [t for t in tu if not _is_pdf_path(t)]
    return result


def _strip_public_pdf_attachments(item):
    if isinstance(item, list):
        return [_strip_public_pdf_attachments(value) for value in item if not _is_pdf_path(value)]
    if not isinstance(item, dict):
        return item

    result = {}
    for key, value in item.items():
        if _is_pdf_path(value):
            continue
        if key in {"photos", "photoUrls", "photoItems"}:
            result[key] = _strip_pdf_photos(value)
        elif key in {"ticketUrls", "ticketFile", "ticketFiles", "attachments", "files", "documents"}:
            if isinstance(value, list):
                result[key] = [v for v in value if not _is_pdf_path(v)]
            elif not _is_pdf_path(value):
                result[key] = value
        else:
            result[key] = _strip_public_pdf_attachments(value)
    return result


def _sanitize_public_travel(travel: dict) -> dict:
    """Strips PDF attachments from an embedded travel blob before it's exposed publicly."""
    travel = _strip_public_pdf_attachments(travel)
    if travel.get("accommodation"):
        travel["accommodation"] = [
            {**acc, "photos": _strip_pdf_photos(acc.get("photos", []))}
            for acc in travel["accommodation"]
        ]
    return travel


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
    return _sanitize_public_travel(travel)


@router.get("/travel/{token}/photos")
async def get_public_photos(token: str):
    travel_id, user_id = _resolve_token(token)
    photos = get_data_service(user_id).get_photos_by_travel_id(travel_id)
    return _strip_pdf_photos(photos)


@router.get("/travel/{token}/timeline")
async def get_public_timeline(token: str):
    travel_id, user_id = _resolve_token(token)
    ds = get_data_service(user_id)
    travel = ds.get_travel_by_id(travel_id)
    if not travel:
        raise HTTPException(404)
    timeline = build_timeline(
        travel,
        ds.get_flights_by_travel_id(travel_id),
        ds.get_car_trips_by_travel_id(travel_id),
        ds.get_other_transports_by_travel_id(travel_id),
        ds.get_souvenirs_by_travel_id(travel_id),
    )
    return _strip_public_pdf_attachments(timeline)


@router.get("/travel/{token}/transport")
async def get_public_transport(token: str):
    travel_id, user_id = _resolve_token(token)
    ds = get_data_service(user_id)
    return {
        "flights": [_strip_pdf_tickets(_add_pln(_resolve_legacy_gpx(f))) for f in ds.get_flights_by_travel_id(travel_id)],
        "carTrips": [_strip_pdf_tickets(_add_car_pln(_resolve_legacy_gpx(t))) for t in ds.get_car_trips_by_travel_id(travel_id)],
        "other": [_strip_pdf_tickets(_add_pln(_resolve_legacy_gpx(t))) for t in ds.get_other_transports_by_travel_id(travel_id)],
    }


@router.get("/travel/{token}/expenses")
async def get_public_expenses(token: str):
    travel_id, user_id = _resolve_token(token)
    ds = get_data_service(user_id)
    travel = ds.get_travel_by_id(travel_id)
    if not travel:
        raise HTTPException(404)
    return _strip_public_pdf_attachments(build_all_expenses(
        [travel],
        ds.get_flights_by_travel_id(travel_id),
        ds.get_car_trips_by_travel_id(travel_id),
        ds.get_other_transports_by_travel_id(travel_id),
        ds.get_souvenirs_by_travel_id(travel_id),
    ))


@router.get("/travel/{token}/souvenirs")
async def get_public_souvenirs(token: str):
    travel_id, user_id = _resolve_token(token)
    ds = get_data_service(user_id)
    return [_strip_public_pdf_attachments(_add_pln(s, date_key="date")) for s in ds.get_souvenirs_by_travel_id(travel_id)]


@router.get("/travel/{token}/accommodations")
async def get_public_accommodations(token: str):
    travel_id, user_id = _resolve_token(token)
    ds = get_data_service(user_id)
    travel = ds.get_travel_by_id(travel_id)
    if not travel:
        raise HTTPException(404)
    return [
        _strip_public_pdf_attachments(_add_pln(
            _normalize_accommodation({
                **acc,
                "travelId": travel_id,
                "travelName": travel["name"],
                "travelCountries": travel.get("countries", []),
            }),
            date_key="checkIn",
        ))
        for acc in travel.get("accommodation", [])
    ]
