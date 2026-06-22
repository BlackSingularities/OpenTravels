import csv
import xml.etree.ElementTree as ET
import math
from fastapi import APIRouter, Depends, Query, HTTPException
from typing import Optional

from ..dependencies import get_current_user
from ..services.data_loader import get_data_loader
from ..services.currency_service import currency_service
from ..config import settings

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
    price_raw = item.get("price")
    try:
        price = float(price_raw) if price_raw is not None else None
    except (TypeError, ValueError):
        price = None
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
    per_page: int = Query(50, ge=1, le=10000),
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


def _sample_gps(points: list, max_pts: int = 500) -> list:
    if len(points) <= max_pts:
        return points
    step = math.ceil(len(points) / max_pts)
    return points[::step]


def _load_flight_gps(flight: dict) -> list:
    csv_file = flight.get("csvFile")
    if not csv_file:
        return []
    csv_path = settings.data_path / csv_file.lstrip("./")
    if not csv_path.exists():
        return []
    coords = []
    try:
        with open(csv_path, "r", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for row in reader:
                pos = row.get("Position", "").strip('"')
                if pos:
                    parts = pos.split(",")
                    if len(parts) == 2:
                        try:
                            coords.append([float(parts[0]), float(parts[1])])
                        except ValueError:
                            pass
    except Exception:
        pass
    return _sample_gps(coords)


def _load_transport_gps(transport: dict) -> list:
    router_file = transport.get("routerFile") or transport.get("routeFile")
    if not router_file:
        return []
    gpx_path = settings.data_path / router_file.lstrip("./")
    if not gpx_path.exists():
        return []
    coords = []
    try:
        tree = ET.parse(gpx_path)
        root = tree.getroot()
        ns = ""
        if root.tag.startswith("{"):
            ns = root.tag.split("}")[0] + "}"
        for trkpt in root.findall(f".//{ns}trkpt"):
            lat = trkpt.get("lat")
            lon = trkpt.get("lon")
            if lat and lon:
                coords.append([float(lat), float(lon)])
    except Exception:
        pass
    return _sample_gps(coords)


@router.get("/flights/{flight_id}/route")
async def get_flight_route(flight_id: str, _: str = Depends(get_current_user)):
    loader = get_data_loader()
    flight = next((f for f in loader.flights if f.get("id") == flight_id), None)
    if not flight:
        raise HTTPException(status_code=404, detail="Flight not found")
    return _load_flight_gps(flight)


@router.get("/car-trips/{trip_id}/route")
async def get_car_trip_route(trip_id: str, _: str = Depends(get_current_user)):
    loader = get_data_loader()
    trip = next((c for c in loader.car_trips if c.get("id") == trip_id), None)
    if not trip:
        raise HTTPException(status_code=404, detail="Car trip not found")
    return _load_transport_gps(trip)


@router.get("/other/{transport_id}/route")
async def get_other_transport_route(transport_id: str, _: str = Depends(get_current_user)):
    loader = get_data_loader()
    transport = next((t for t in loader.other_transports if t.get("id") == transport_id), None)
    if not transport:
        raise HTTPException(status_code=404, detail="Transport not found")
    return _load_transport_gps(transport)
