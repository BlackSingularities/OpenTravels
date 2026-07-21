import csv
import json
import re
import xml.etree.ElementTree as ET
import math
from fastapi import APIRouter, Depends, Query, HTTPException, UploadFile, File
from typing import Optional

from ..dependencies import get_current_user
from ..services.user_service import User
from ..services.data_service import get_data_service
from ..services.currency_service import currency_service
from ..database import db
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
    existing_pln = item.get("pricePln")
    if existing_pln is not None:
        try:
            result["pricePln"] = float(existing_pln)
        except (TypeError, ValueError):
            result["pricePln"] = existing_pln
    elif price and currency and currency.upper() != "PLN":
        result["pricePln"] = currency_service.convert_to_pln(price, currency, date)
    else:
        result["pricePln"] = price
    tf = result.get("ticketFile")
    if isinstance(tf, list):
        result["ticketFile"] = [_rewrite_ticket(t) for t in tf if t]
    elif isinstance(tf, str) and tf:
        result["ticketFile"] = [_rewrite_ticket(tf)]
    return result


def _to_float(value, default: float = 0.0) -> float:
    try:
        if value is None or value == "":
            return default
        return float(value)
    except (TypeError, ValueError):
        return default


def _add_car_pln(item: dict) -> dict:
    result = {**item}
    if item.get("pricePln") is not None:
        result["pricePln"] = _to_float(item.get("pricePln"))
        return result

    date = (item.get("date") or item.get("departureTime") or "")[:10] or None
    trip_cost = _to_float(item.get("tripCost") or item.get("rentalCost"))
    fuel_cost = _to_float(item.get("fuelCost"))
    trip_currency = item.get("tripCurrency") or item.get("currency") or "PLN"
    fuel_currency = item.get("fuelCurrency") or "PLN"
    result["pricePln"] = round(
        currency_service.convert_to_pln(trip_cost, trip_currency, date)
        + currency_service.convert_to_pln(fuel_cost, fuel_currency, date),
        2,
    )
    return result


@router.get("/flights")
async def list_flights(
    travel_id: Optional[str] = Query(None),
    airline: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=10000),
    current_user: User = Depends(get_current_user),
):
    ds = get_data_service(current_user.id)
    flights = ds.flights
    if travel_id:
        flights = [f for f in flights if f.get("travelId") == travel_id]
    if airline:
        flights = [f for f in flights if f.get("airline") == airline]
    if search:
        q = search.lower()
        flights = [f for f in flights if q in (f.get("flightNumber") or "").lower()
                   or q in (f.get("airline") or "").lower()
                   or q in (f.get("from", {}).get("city") or "").lower()
                   or q in (f.get("to", {}).get("city") or "").lower()]
    total = len(flights)
    start = (page - 1) * per_page
    items = ds.attach_linked_attraction_info([_add_pln(f) for f in flights[start:start + per_page]])
    return {
        "total": total, "page": page, "perPage": per_page,
        "totalPages": (total + per_page - 1) // per_page,
        "items": items,
    }


@router.get("/flights/{flight_id}")
async def get_flight(flight_id: str, current_user: User = Depends(get_current_user)):
    flight = next((f for f in get_data_service(current_user.id).flights if f.get("id") == flight_id), None)
    if not flight:
        raise HTTPException(404, "Flight not found")
    return flight


@router.get("/car-trips")
async def list_car_trips(
    travel_id: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
):
    ds = get_data_service(current_user.id)
    trips = ds.car_trips
    if travel_id:
        trips = [c for c in trips if c.get("travelId") == travel_id]
    return ds.attach_linked_attraction_info([_add_car_pln(t) for t in trips])


@router.get("/other")
async def list_other_transports(
    travel_id: Optional[str] = Query(None),
    type_: Optional[str] = Query(None, alias="type"),
    current_user: User = Depends(get_current_user),
):
    ds = get_data_service(current_user.id)
    transports = ds.other_transports
    if travel_id:
        transports = [t for t in transports if t.get("travelId") == travel_id]
    if type_:
        transports = [t for t in transports if t.get("type") == type_]
    return ds.attach_linked_attraction_info([_add_pln(t) for t in transports])


@router.get("/all")
async def list_all_transport(
    travel_id: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
):
    ds = get_data_service(current_user.id)
    flights = ds.flights
    cars = ds.car_trips
    others = ds.other_transports
    if travel_id:
        flights = [f for f in flights if f.get("travelId") == travel_id]
        cars = [c for c in cars if c.get("travelId") == travel_id]
        others = [t for t in others if t.get("travelId") == travel_id]
    return {
        "flights": ds.attach_linked_attraction_info([_add_pln(f) for f in flights]),
        "carTrips": ds.attach_linked_attraction_info([_add_car_pln(c) for c in cars]),
        "other": ds.attach_linked_attraction_info([_add_pln(t) for t in others]),
        "totals": {"flights": len(flights), "carTrips": len(cars), "other": len(others)},
    }


def _sample_gps(points: list, max_pts: int = 500) -> list:
    if len(points) <= max_pts:
        return points
    return points[::math.ceil(len(points) / max_pts)]


def _parse_fr24_csv(csv_path) -> list:
    coords = []
    try:
        with open(csv_path, encoding="utf-8") as f:
            for row in csv.DictReader(f):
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
    return coords


def _resolve_data_path(raw: str):
    """Resolve a stored file path (may use Windows or Unix separators) relative to data_path."""
    normalized = raw.replace("\\", "/").lstrip("./")
    return settings.data_path / normalized


def _load_flight_gps(flight: dict) -> list:
    # Strip signed-media query (?expires=&sig=) before resolving to a file path.
    gpx_url = (flight.get("gpxUrl") or "").split("?", 1)[0]
    csv_file = flight.get("csvFile") or ""

    if gpx_url:
        if gpx_url.startswith("/api/gpx/uploads/"):
            gpx_path = settings.data_path / "assets" / "gpx" / "uploads" / gpx_url.removeprefix("/api/gpx/uploads/")
            if gpx_path.exists():
                coords = []
                try:
                    tree = ET.parse(gpx_path)
                    root = tree.getroot()
                    ns = root.tag.split("}")[0] + "}" if root.tag.startswith("{") else ""
                    for trkpt in root.findall(f".//{ns}trkpt"):
                        lat, lon = trkpt.get("lat"), trkpt.get("lon")
                        if lat and lon:
                            coords.append([float(lat), float(lon)])
                except Exception:
                    pass
                if coords:
                    return _sample_gps(coords)

    if csv_file:
        csv_path = _resolve_data_path(csv_file)
        if not csv_path.exists():
            return []
        return _sample_gps(_parse_fr24_csv(csv_path))

    return []


def _load_transport_gps(transport: dict) -> list:
    # Strip signed-media query (?expires=&sig=) before resolving to a file path.
    gpx_url = (transport.get("gpxUrl") or "").split("?", 1)[0]
    if not gpx_url:
        return []
    if gpx_url.startswith("/api/brouter/"):
        gpx_path = settings.data_path / "data" / "brouter" / gpx_url.removeprefix("/api/brouter/")
    elif gpx_url.startswith("/api/gpx/uploads/"):
        gpx_path = settings.data_path / "assets" / "gpx" / "uploads" / gpx_url.removeprefix("/api/gpx/uploads/")
    else:
        gpx_path = _resolve_data_path(gpx_url)
    if not gpx_path.exists():
        return []
    coords = []
    try:
        tree = ET.parse(gpx_path)
        root = tree.getroot()
        ns = root.tag.split("}")[0] + "}" if root.tag.startswith("{") else ""
        for trkpt in root.findall(f".//{ns}trkpt"):
            lat, lon = trkpt.get("lat"), trkpt.get("lon")
            if lat and lon:
                coords.append([float(lat), float(lon)])
    except Exception:
        pass
    return _sample_gps(coords)


@router.get("/fr24/{filename}", response_class=None)
async def get_fr24_as_gpx(filename: str, current_user: User = Depends(get_current_user)):
    """Serve a FlightRadar24 CSV file as synthesised GPX XML for the editor map preview."""
    from fastapi.responses import Response
    import re
    if not re.match(r'^[\w\-]+\.csv$', filename):
        raise HTTPException(400, "Invalid filename")
    csv_path = settings.data_path / "data" / "loty_fr24" / filename
    if not csv_path.exists():
        raise HTTPException(404, "File not found")
    coords = []
    try:
        with open(csv_path, encoding="utf-8") as f:
            for row in csv.DictReader(f):
                pos = row.get("Position", "").strip('"')
                alt = row.get("Altitude", "0")
                if pos:
                    parts = pos.split(",")
                    if len(parts) == 2:
                        try:
                            coords.append((float(parts[0]), float(parts[1]), float(alt or 0)))
                        except ValueError:
                            pass
    except Exception as exc:
        raise HTTPException(500, str(exc))
    coords = _sample_gps([[c[0], c[1]] for c in coords])
    gpx = '<?xml version="1.0" encoding="UTF-8"?>\n'
    gpx += '<gpx version="1.1" creator="travels" xmlns="http://www.topografix.com/GPX/1/1">\n'
    gpx += '  <trk><trkseg>\n'
    for lat, lon in coords:
        gpx += f'    <trkpt lat="{lat}" lon="{lon}"/>\n'
    gpx += '  </trkseg></trk>\n</gpx>'
    return Response(content=gpx, media_type="application/gpx+xml")


@router.get("/flights/{flight_id}/route")
async def get_flight_route(flight_id: str, current_user: User = Depends(get_current_user)):
    flight = next((f for f in get_data_service(current_user.id).flights if f.get("id") == flight_id), None)
    if not flight:
        raise HTTPException(404, "Flight not found")
    return _load_flight_gps(flight)


@router.post("/flights/{flight_id}/fr24")
async def upload_flight_fr24(
    flight_id: str,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    """Upload a FlightRadar24 CSV file for a flight and link it."""
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(400, "Only .csv files are accepted")
    safe = re.sub(r"[^\w\-.]", "_", file.filename)
    dest_dir = settings.data_path / "data" / "loty_fr24"
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / safe
    content = await file.read()
    dest.write_bytes(content)
    csv_file = f"./data/loty_fr24/{safe}"
    with db() as conn:
        row = conn.execute(
            "SELECT data FROM flights WHERE id=? AND user_id=?",
            (flight_id, current_user.id),
        ).fetchone()
        if not row:
            raise HTTPException(404, "Flight not found")
        data = json.loads(row[0])
        data["csvFile"] = csv_file
        # FR24 track is a flight-only distance/endpoint source — recompute now.
        from ..services.derived_fields import compute_derived
        compute_derived("flights", data)
        conn.execute(
            "UPDATE flights SET data=? WHERE id=? AND user_id=?",
            (json.dumps(data), flight_id, current_user.id),
        )
    return {"csvFile": csv_file}


@router.delete("/flights/{flight_id}/fr24")
async def delete_flight_fr24(flight_id: str, current_user: User = Depends(get_current_user)):
    """Remove the FR24 CSV link from a flight (file stays on disk)."""
    with db() as conn:
        row = conn.execute(
            "SELECT data FROM flights WHERE id=? AND user_id=?",
            (flight_id, current_user.id),
        ).fetchone()
        if not row:
            raise HTTPException(404, "Flight not found")
        data = json.loads(row[0])
        data.pop("csvFile", None)
        conn.execute(
            "UPDATE flights SET data=? WHERE id=? AND user_id=?",
            (json.dumps(data), flight_id, current_user.id),
        )
    return {"ok": True}


@router.get("/car-trips/{trip_id}/route")
async def get_car_trip_route(trip_id: str, current_user: User = Depends(get_current_user)):
    trip = next((c for c in get_data_service(current_user.id).car_trips if c.get("id") == trip_id), None)
    if not trip:
        raise HTTPException(404, "Car trip not found")
    return _load_transport_gps(trip)


@router.get("/other/{transport_id}/route")
async def get_other_transport_route(transport_id: str, current_user: User = Depends(get_current_user)):
    t = next((t for t in get_data_service(current_user.id).other_transports if t.get("id") == transport_id), None)
    if not t:
        raise HTTPException(404, "Transport not found")
    return _load_transport_gps(t)


@router.get("")
async def list_all_transport_combined(
    travel_id: Optional[str] = Query(None),
    type_: Optional[str] = Query(None, alias="type"),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=10000),
    current_user: User = Depends(get_current_user),
):
    ds = get_data_service(current_user.id)
    flights = [{"category": "flight", **f} for f in ds.flights]
    cars = [{"category": "car", **c} for c in ds.car_trips]
    others = [{"category": t.get("type", "other"), **t} for t in ds.other_transports]
    all_items = flights + others + cars

    if travel_id:
        all_items = [i for i in all_items if i.get("travelId") == travel_id]
    if type_:
        all_items = [i for i in all_items if i.get("category") == type_]
    if search:
        q = search.lower()
        all_items = [i for i in all_items if q in (i.get("from", {}).get("city") or i.get("from") or "").lower()
                     or q in (i.get("to", {}).get("city") or i.get("to") or "").lower()
                     or q in (i.get("airline") or "").lower()
                     or q in (i.get("operator") or "").lower()]

    all_items.sort(key=lambda x: x.get("departureTime") or x.get("date") or "", reverse=True)
    total = len(all_items)
    start = (page - 1) * per_page
    items = ds.attach_linked_attraction_info([
        _add_car_pln(i) if i.get("category") == "car" else _add_pln(i)
        for i in all_items[start:start + per_page]
    ])
    return {
        "total": total, "page": page, "perPage": per_page,
        "totalPages": (total + per_page - 1) // per_page,
        "items": items,
    }
