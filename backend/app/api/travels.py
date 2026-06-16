from fastapi import APIRouter, Depends, HTTPException, Query
from typing import List, Optional

from ..dependencies import get_current_user
from ..services.data_loader import get_data_loader
from ..services.timeline_builder import build_timeline
from ..services.expense_aggregator import build_all_expenses
from ..services.currency_service import currency_service


def _rewrite_ticket(path: str) -> str:
    """Convert ./data/tickets/xxx.pdf → /api/tickets/xxx.pdf"""
    if not path:
        return path
    p = path.replace("\\", "/")
    prefix = "./data/tickets/"
    if p.startswith(prefix):
        return f"/api/tickets/{p[len(prefix):]}"
    if "/data/tickets/" in p:
        return f"/api/tickets/{p.split('/data/tickets/')[-1]}"
    return p


def _add_pln(item: dict, amount_key: str = "price", date_key: str = "departureTime") -> dict:
    amount = item.get(amount_key)
    currency = item.get("currency", "PLN")
    date = (item.get(date_key) or item.get("date") or item.get("checkIn") or "")[:10] or None
    result = {**item}
    if amount and currency and currency != "PLN":
        result["pricePln"] = currency_service.convert_to_pln(amount, currency, date)
    else:
        result["pricePln"] = amount
    # Rewrite ticket file paths so frontend can download them
    tf = result.get("ticketFile")
    if isinstance(tf, list):
        result["ticketFile"] = [_rewrite_ticket(t) for t in tf if t]
    elif isinstance(tf, str) and tf:
        result["ticketFile"] = [_rewrite_ticket(tf)]
    return result

router = APIRouter(prefix="/api/travels", tags=["travels"])


def _parse_coords(c) -> list | None:
    if not c:
        return None
    if isinstance(c, (list, tuple)) and len(c) >= 2:
        try:
            return [float(c[0]), float(c[1])]
        except (ValueError, TypeError):
            return None
    if isinstance(c, str):
        parts = c.split(",")
        if len(parts) >= 2:
            try:
                return [float(parts[0].strip()), float(parts[1].strip())]
            except ValueError:
                return None
    return None


def _travel_summary(t: dict, flights: list, photo_count: int) -> dict:
    start = t.get("startDate", "")
    end = t.get("endDate", "")
    days = 0
    if start and end:
        try:
            from datetime import date
            days = (date.fromisoformat(end) - date.fromisoformat(start)).days + 1
        except Exception:
            pass

    map_arcs = []
    for f in flights:
        fc = _parse_coords(f.get("from", {}).get("coordinates"))
        tc = _parse_coords(f.get("to", {}).get("coordinates"))
        if fc and tc:
            map_arcs.append({"from": fc, "to": tc})

    return {
        "id": t["id"],
        "name": t["name"],
        "description": t.get("description"),
        "startDate": start,
        "endDate": end,
        "coverImage": t.get("coverImage"),
        "coverThumbnail": t.get("cover-thumbnail"),
        "countries": t.get("countries", []),
        "participants": t.get("participants", []),
        "durationDays": days,
        "accommodationCount": len(t.get("accommodation", [])),
        "timelineCount": len(t.get("timeline", [])),
        "citiesCount": len(t.get("odwiedzone_miasta", [])),
        "tags": t.get("tags", []),
        "flightCount": len(flights),
        "photoCount": photo_count,
        "mapArcs": map_arcs,
    }


@router.get("")
async def list_travels(
    country: Optional[str] = Query(None),
    year: Optional[int] = Query(None),
    search: Optional[str] = Query(None),
    _: str = Depends(get_current_user),
):
    loader = get_data_loader()
    travels = loader.travels

    if country:
        travels = [t for t in travels if country in t.get("countries", [])]
    if year:
        travels = [t for t in travels if t.get("startDate", "").startswith(str(year))]
    if search:
        q = search.lower()
        travels = [
            t for t in travels
            if q in t.get("name", "").lower()
            or any(q in c.lower() for c in t.get("countries", []))
        ]

    # Pre-group flights and photos by travelId to avoid N queries
    flights_by_travel: dict[str, list] = {}
    for f in loader.flights:
        tid = f.get("travelId")
        if tid:
            flights_by_travel.setdefault(tid, []).append(f)

    photos_by_travel: dict[str, int] = {}
    for p in loader.photos:
        tid = p.get("travelId")
        if tid:
            photos_by_travel[tid] = photos_by_travel.get(tid, 0) + 1

    return [
        _travel_summary(t, flights_by_travel.get(t["id"], []), photos_by_travel.get(t["id"], 0))
        for t in travels
    ]


@router.get("/meta")
async def travels_meta(_: str = Depends(get_current_user)):
    loader = get_data_loader()
    countries = sorted({c for t in loader.travels for c in t.get("countries", [])})
    years = sorted({t["startDate"][:4] for t in loader.travels if t.get("startDate")}, reverse=True)
    return {"countries": countries, "years": years}


@router.get("/{travel_id}")
async def get_travel(travel_id: str, _: str = Depends(get_current_user)):
    loader = get_data_loader()
    travel = loader.get_travel_by_id(travel_id)
    if not travel:
        raise HTTPException(status_code=404, detail="Travel not found")
    return travel


@router.get("/{travel_id}/timeline")
async def get_travel_timeline(travel_id: str, _: str = Depends(get_current_user)):
    loader = get_data_loader()
    travel = loader.get_travel_by_id(travel_id)
    if not travel:
        raise HTTPException(status_code=404, detail="Travel not found")
    flights = loader.get_flights_by_travel_id(travel_id)
    car_trips = loader.get_car_trips_by_travel_id(travel_id)
    other = loader.get_other_transports_by_travel_id(travel_id)
    return build_timeline(travel, flights, car_trips, other)


@router.get("/{travel_id}/photos")
async def get_travel_photos(travel_id: str, _: str = Depends(get_current_user)):
    loader = get_data_loader()
    return loader.get_photos_by_travel_id(travel_id)


@router.get("/{travel_id}/expenses")
async def get_travel_expenses(travel_id: str, _: str = Depends(get_current_user)):
    loader = get_data_loader()
    travel = loader.get_travel_by_id(travel_id)
    if not travel:
        raise HTTPException(status_code=404, detail="Travel not found")
    all_expenses = build_all_expenses(
        [travel],
        loader.get_flights_by_travel_id(travel_id),
        loader.get_car_trips_by_travel_id(travel_id),
        loader.get_other_transports_by_travel_id(travel_id),
        loader.get_souvenirs_by_travel_id(travel_id),
    )
    return all_expenses


@router.get("/{travel_id}/transport")
async def get_travel_transport(travel_id: str, _: str = Depends(get_current_user)):
    loader = get_data_loader()
    return {
        "flights": [_add_pln(f) for f in loader.get_flights_by_travel_id(travel_id)],
        "carTrips": loader.get_car_trips_by_travel_id(travel_id),
        "other": [_add_pln(t) for t in loader.get_other_transports_by_travel_id(travel_id)],
    }


@router.get("/{travel_id}/souvenirs")
async def get_travel_souvenirs(travel_id: str, _: str = Depends(get_current_user)):
    loader = get_data_loader()
    return [_add_pln(s, date_key="date") for s in loader.get_souvenirs_by_travel_id(travel_id)]


@router.get("/{travel_id}/accommodations")
async def get_travel_accommodations(travel_id: str, _: str = Depends(get_current_user)):
    loader = get_data_loader()
    travel = loader.get_travel_by_id(travel_id)
    if not travel:
        raise HTTPException(status_code=404, detail="Travel not found")
    result = []
    for acc in travel.get("accommodation", []):
        item = {**acc, "travelId": travel_id, "travelName": travel["name"]}
        result.append(_add_pln(item, date_key="checkIn"))
    return result
