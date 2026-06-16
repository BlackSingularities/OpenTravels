from fastapi import APIRouter, Depends, Query, HTTPException
from typing import Optional

from ..dependencies import get_current_user
from ..services.data_loader import get_data_loader
from ..services.currency_service import currency_service

router = APIRouter(prefix="/api/transport", tags=["transport"])


def _rewrite_ticket(path: str) -> str:
    if not path:
        return path
    p = path.replace("\\", "/")
    prefix = "./data/tickets/"
    if p.startswith(prefix):
        return f"/api/tickets/{p[len(prefix):]}"
    if "/data/tickets/" in p:
        return f"/api/tickets/{p.split('/data/tickets/')[-1]}"
    return p


def _add_pln(item: dict, date_key: str = "departureTime") -> dict:
    price = item.get("price")
    currency = item.get("currency", "PLN")
    date = (item.get(date_key) or "")[:10] or None
    result = {**item}
    if price and currency and currency != "PLN":
        result["pricePln"] = currency_service.convert_to_pln(price, currency, date)
    else:
        result["pricePln"] = price
    # Rewrite ticket file paths
    tf = result.get("ticketFile")
    if isinstance(tf, list):
        result["ticketFile"] = [_rewrite_ticket(t) for t in tf if t]
    elif isinstance(tf, str) and tf:
        result["ticketFile"] = [_rewrite_ticket(tf)]
    return result


@router.get("/flights")
async def list_flights(
    travel_id: Optional[str] = Query(None),
    airline: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    _: str = Depends(get_current_user),
):
    loader = get_data_loader()
    flights = loader.flights

    if travel_id:
        flights = [f for f in flights if f.get("travelId") == travel_id]
    if airline:
        flights = [f for f in flights if f.get("airline") == airline]
    if search:
        q = search.lower()
        flights = [
            f for f in flights
            if q in (f.get("flightNumber") or "").lower()
            or q in (f.get("airline") or "").lower()
            or q in (f.get("from", {}).get("city") or "").lower()
            or q in (f.get("to", {}).get("city") or "").lower()
        ]

    total = len(flights)
    start = (page - 1) * per_page
    return {
        "total": total,
        "page": page,
        "perPage": per_page,
        "totalPages": (total + per_page - 1) // per_page,
        "items": [_add_pln(f) for f in flights[start:start + per_page]],
    }


@router.get("/flights/{flight_id}")
async def get_flight(flight_id: str, _: str = Depends(get_current_user)):
    loader = get_data_loader()
    flight = next((f for f in loader.flights if f.get("id") == flight_id), None)
    if not flight:
        raise HTTPException(status_code=404, detail="Flight not found")
    return flight


@router.get("/car-trips")
async def list_car_trips(
    travel_id: Optional[str] = Query(None),
    _: str = Depends(get_current_user),
):
    loader = get_data_loader()
    trips = loader.car_trips
    if travel_id:
        trips = [c for c in trips if c.get("travelId") == travel_id]
    return trips


@router.get("/other")
async def list_other_transports(
    travel_id: Optional[str] = Query(None),
    type_: Optional[str] = Query(None, alias="type"),
    _: str = Depends(get_current_user),
):
    loader = get_data_loader()
    transports = loader.other_transports
    if travel_id:
        transports = [t for t in transports if t.get("travelId") == travel_id]
    if type_:
        transports = [t for t in transports if t.get("type") == type_]
    return [_add_pln(t) for t in transports]


@router.get("/all")
async def list_all_transport(
    travel_id: Optional[str] = Query(None),
    _: str = Depends(get_current_user),
):
    loader = get_data_loader()
    flights = loader.flights
    cars = loader.car_trips
    others = loader.other_transports

    if travel_id:
        flights = [f for f in flights if f.get("travelId") == travel_id]
        cars = [c for c in cars if c.get("travelId") == travel_id]
        others = [t for t in others if t.get("travelId") == travel_id]

    return {
        "flights": [_add_pln(f) for f in flights],
        "carTrips": cars,
        "other": [_add_pln(t) for t in others],
        "totals": {
            "flights": len(flights),
            "carTrips": len(cars),
            "other": len(others),
        }
    }
