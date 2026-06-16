import csv
import xml.etree.ElementTree as ET
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query

from ..dependencies import get_current_user
from ..services.data_loader import get_data_loader
from ..services.geocoding_service import geocoding_service
from ..config import settings

router = APIRouter(prefix="/api/map", tags=["map"])

MAX_GPS_POINTS = 500  # sample GPS routes to keep response size reasonable


def _parse_coords(coords) -> list | None:
    if not coords:
        return None
    if isinstance(coords, (list, tuple)) and len(coords) >= 2:
        try:
            return [float(coords[0]), float(coords[1])]
        except (ValueError, TypeError):
            return None
    if isinstance(coords, str):
        parts = coords.split(",")
        if len(parts) >= 2:
            try:
                return [float(parts[0].strip()), float(parts[1].strip())]
            except ValueError:
                return None
    return None


def _sample(points: list, max_pts: int) -> list:
    if len(points) <= max_pts:
        return points
    import math
    step = math.ceil(len(points) / max_pts)
    return points[::step]


def _load_flight_gps(flight: dict) -> list:
    csv_file = flight.get("csvFile")
    if not csv_file:
        return []
    csv_path = settings.data_path / csv_file.lstrip("./")
    if not csv_path.exists():
        return []
    coordinates = []
    try:
        with open(csv_path, "r", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for row in reader:
                pos = row.get("Position", "").strip('"')
                if pos:
                    parts = pos.split(",")
                    if len(parts) == 2:
                        try:
                            coordinates.append([float(parts[0]), float(parts[1])])
                        except ValueError:
                            pass
    except Exception:
        pass
    return _sample(coordinates, MAX_GPS_POINTS)


def _load_transport_gps(transport: dict) -> list:
    router_file = transport.get("routerFile") or transport.get("routeFile")
    if not router_file:
        return []
    gpx_path = settings.data_path / router_file.lstrip("./")
    if not gpx_path.exists():
        return []
    coordinates = []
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
                coordinates.append([float(lat), float(lon)])
    except Exception:
        pass
    return _sample(coordinates, MAX_GPS_POINTS)


def _build_flights(flights: list) -> list:
    result = []
    for f in flights:
        from_coords = _parse_coords(f.get("from", {}).get("coordinates"))
        to_coords = _parse_coords(f.get("to", {}).get("coordinates"))
        if not from_coords or not to_coords:
            continue
        has_gps = bool(f.get("csvFile"))
        gps = _load_flight_gps(f) if has_gps else []
        result.append({
            "id": f.get("id"),
            "from": {
                "airport": f.get("from", {}).get("airport"),
                "city": f.get("from", {}).get("city"),
                "coordinates": from_coords,
            },
            "to": {
                "airport": f.get("to", {}).get("airport"),
                "city": f.get("to", {}).get("city"),
                "coordinates": to_coords,
            },
            "travelId": f.get("travelId"),
            "airline": f.get("airline"),
            "flightNumber": f.get("flightNumber"),
            "aircraft": f.get("aircraft"),
            "distance": f.get("distance"),
            "duration": f.get("duration"),
            "departureTime": f.get("departureTime"),
            "arrivalTime": f.get("arrivalTime"),
            "hasGPS": has_gps,
            "gpsCoordinates": gps,
        })
    return result


def _build_car_trips(car_trips: list) -> list:
    result = []
    for c in car_trips:
        from_coords = _parse_coords(c.get("fromCoordinates"))
        to_coords = _parse_coords(c.get("toCoordinates"))
        if not from_coords or not to_coords:
            continue
        result.append({
            "id": c.get("id"),
            "from": c.get("from"),
            "to": c.get("to"),
            "fromCoordinates": from_coords,
            "toCoordinates": to_coords,
            "distance": c.get("distance"),
            "duration": c.get("duration"),
            "date": c.get("date") or c.get("departureTime"),
            "vehicle": c.get("vehicle"),
            "travelId": c.get("travelId"),
            "notes": c.get("notes"),
        })
    return result


def _build_transports(transports: list) -> list:
    result = []
    for t in transports:
        from_coords = _parse_coords(t.get("fromCoordinates"))
        to_coords = _parse_coords(t.get("toCoordinates"))
        if not from_coords or not to_coords:
            continue
        gps = _load_transport_gps(t)  # returns [] if file missing or unreadable
        has_gps = len(gps) > 1
        result.append({
            "id": t.get("id"),
            "type": t.get("type"),
            "from": t.get("from"),
            "to": t.get("to"),
            "fromCoordinates": from_coords,
            "toCoordinates": to_coords,
            "distance": t.get("distance"),
            "duration": t.get("duration"),
            "departureTime": t.get("departureTime"),
            "travelId": t.get("travelId"),
            "hasGPS": has_gps,
            "gpsCoordinates": gps,
            "price": t.get("price"),
            "currency": t.get("currency"),
            "notes": t.get("notes"),
        })
    return result


def _resolve_acc_coords(acc: dict) -> list | None:
    coords = _parse_coords(acc.get("coordinates"))
    if coords:
        return coords
    raw = acc.get("coordinates")
    if raw and isinstance(raw, str):
        return geocoding_service.geocode(raw)
    return None


def _build_acc_pins(accommodations: list) -> list:
    result = []
    for acc in accommodations:
        coords = _resolve_acc_coords(acc)
        if not coords:
            continue
        result.append({
            "name": acc.get("name"),
            "city": acc.get("city"),
            "coordinates": coords,
            "travelId": acc.get("travelId"),
            "travelName": acc.get("travelName"),
            "checkIn": acc.get("checkIn"),
            "checkOut": acc.get("checkOut"),
            "price": acc.get("price"),
            "currency": acc.get("currency"),
            "beds": acc.get("beds"),
            "wifi": acc.get("wifi"),
            "airConditioning": acc.get("airConditioning"),
            "photos": (acc.get("photos") or [])[:3],
            "usługodawca": acc.get("usługodawca"),
        })
    return result


def _build_activities(travels: list) -> dict:
    activities, restaurants, attractions = [], [], []
    for travel in travels:
        for entry in travel.get("timeline", []):
            if entry.get("type") != "activity":
                continue
            coords = _parse_coords(entry.get("coordinates"))
            if not coords:
                continue
            item = {
                "name": entry.get("name") or entry.get("description"),
                "coordinates": coords,
                "date": entry.get("date"),
                "category": entry.get("category"),
                "subcategory": entry.get("subcategory"),
                "price": entry.get("price") or entry.get("amount"),
                "currency": entry.get("currency"),
                "location": entry.get("location") or entry.get("address"),
                "notes": entry.get("notes"),
                "travelId": travel["id"],
                "travelName": travel["name"],
            }
            cat = (entry.get("category") or "").lower()
            if cat == "jedzenie":
                restaurants.append(item)
            elif cat == "atrakcje":
                attractions.append(item)
            else:
                activities.append(item)
    return {"activities": activities, "restaurants": restaurants, "attractions": attractions}


def _build_photo_pins(photos: list) -> list:
    result = []
    for p in photos:
        coords = _parse_coords(p.get("coordinates"))
        if not coords:
            continue
        result.append({
            "id": p.get("id"),
            "coordinates": coords,
            "thumbnailPath": p.get("thumbnailPath"),
            "location": p.get("location"),
            "title": p.get("title"),
            "date": p.get("date"),
            "travelId": p.get("travelId"),
        })
    return result


def _build_souvenirs(souvenirs: list) -> list:
    result = []
    for s in souvenirs:
        coords = _parse_coords(s.get("coordinates"))
        if not coords:
            continue
        result.append({
            "id": s.get("id"),
            "name": s.get("name"),
            "coordinates": coords,
            "date": s.get("date"),
            "type": s.get("type"),
            "location": s.get("location"),
            "shop": s.get("shop"),
            "price": s.get("price"),
            "currency": s.get("currency"),
            "travelId": s.get("travelId"),
            "thumbnailPath": s.get("thumbnailPath"),
        })
    return result


@router.get("/world")
async def get_world_map_data(
    year: Optional[int] = Query(None),
    travel_id: Optional[str] = Query(None),
    _: str = Depends(get_current_user),
):
    loader = get_data_loader()

    # Apply filters to travels
    travels = loader.travels
    if year:
        travels = [t for t in travels if (t.get("startDate") or "").startswith(str(year))]
    if travel_id:
        travels = [t for t in travels if t.get("id") == travel_id]

    travel_ids = {t["id"] for t in travels}

    flights = _build_flights([f for f in loader.flights if f.get("travelId") in travel_ids])
    car_trips = _build_car_trips([c for c in loader.car_trips if c.get("travelId") in travel_ids])
    other_transports = _build_transports([t for t in loader.other_transports if t.get("travelId") in travel_ids])
    photo_pins = _build_photo_pins([p for p in loader.photos if p.get("travelId") in travel_ids])
    acc_pins = _build_acc_pins([a for a in loader.get_accommodations() if a.get("travelId") in travel_ids])
    activity_data = _build_activities(travels)
    souvenirs = _build_souvenirs([s for s in loader.souvenirs if s.get("travelId") in travel_ids])

    cities = []
    for travel in travels:
        for miasto in travel.get("odwiedzone_miasta", []):
            cities.append({
                "miasto": miasto.get("miasto"),
                "kraj": miasto.get("kraj"),
                "daty": miasto.get("daty", []),
                "travelId": travel["id"],
                "travelName": travel["name"],
            })

    countries = sorted({c for t in travels for c in t.get("countries", [])})

    return {
        "cities": cities,
        "flights": flights,
        "carTrips": car_trips,
        "otherTransports": other_transports,
        "photoPins": photo_pins,
        "accommodationPins": acc_pins,
        "activities": activity_data["activities"],
        "restaurants": activity_data["restaurants"],
        "attractions": activity_data["attractions"],
        "souvenirs": souvenirs,
        "visitedCountries": countries,
        # legacy compat
        "flightArcs": flights,
    }


@router.get("/travel/{travel_id}")
async def get_travel_map_data(travel_id: str, _: str = Depends(get_current_user)):
    loader = get_data_loader()
    travel = loader.get_travel_by_id(travel_id)
    if not travel:
        raise HTTPException(status_code=404, detail="Travel not found")

    flights = _build_flights(loader.get_flights_by_travel_id(travel_id))
    car_trips = _build_car_trips(loader.get_car_trips_by_travel_id(travel_id))
    other_transports = _build_transports(loader.get_other_transports_by_travel_id(travel_id))

    photos = loader.get_photos_by_travel_id(travel_id)
    photo_pins = _build_photo_pins(photos)

    acc_pins = _build_acc_pins([
        {**acc, "travelId": travel["id"], "travelName": travel["name"]}
        for acc in travel.get("accommodation", [])
    ])

    activity_data = _build_activities([travel])
    souvenirs = _build_souvenirs(loader.get_souvenirs_by_travel_id(travel_id))

    cities = [
        {"miasto": m.get("miasto"), "kraj": m.get("kraj"), "daty": m.get("daty", [])}
        for m in travel.get("odwiedzone_miasta", [])
    ]

    return {
        "cities": cities,
        "flights": flights,
        "carTrips": car_trips,
        "otherTransports": other_transports,
        "photoPins": photo_pins,
        "accommodationPins": acc_pins,
        "activities": activity_data["activities"],
        "restaurants": activity_data["restaurants"],
        "attractions": activity_data["attractions"],
        "souvenirs": souvenirs,
        # legacy compat
        "flightArcs": flights,
    }
