import math
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query

from ..dependencies import get_current_user
from ..services.user_service import User, get_effective_user_id
from ..services.data_service import get_data_service
from ..services.geocoding_service import geocoding_service
from ..services.canonical import effective_checkin, effective_checkout, visited_cities
from ..services.gpx_cache import parse_gpx_trackpoints, parse_fr24_csv_trackpoints
from ..services import library_service
from ..config import settings

router = APIRouter(prefix="/api/map", tags=["map"])
MAX_GPS_POINTS = 500


def _parse_coords(coords) -> list | None:
    if not coords:
        return None
    if isinstance(coords, (list, tuple)) and len(coords) >= 2:
        try:
            parsed = [float(coords[0]), float(coords[1])]
        except (ValueError, TypeError):
            return None
        return parsed if all(math.isfinite(value) for value in parsed) else None
    if isinstance(coords, str):
        parts = coords.split(",")
        if len(parts) >= 2:
            try:
                parsed = [float(parts[0].strip()), float(parts[1].strip())]
            except ValueError:
                return None
            return parsed if all(math.isfinite(value) for value in parsed) else None
    return None


def _sample(points: list, max_pts: int) -> list:
    if len(points) <= max_pts:
        return points
    import math
    return points[::math.ceil(len(points) / max_pts)]


def track_file(rec: dict, flight: bool) -> "Path | None":
    """The track file of a flight (GPX upload or FR24 CSV) or of another
    transport / car trip (router file or GPX upload), when it exists."""
    gpx_url = (rec.get("gpxUrl") or "").split("?", 1)[0]
    path = None
    if flight:
        if gpx_url.startswith("/api/gpx/uploads/"):
            path = settings.data_path / "assets" / "gpx" / "uploads" / gpx_url.removeprefix("/api/gpx/uploads/")
        elif not gpx_url and rec.get("csvFile"):
            path = settings.data_path / str(rec["csvFile"]).lstrip("./")
    else:
        router_file = rec.get("routerFile") or rec.get("routeFile")
        if router_file:
            path = settings.data_path / router_file.lstrip("./")
        elif gpx_url.startswith("/api/brouter/"):
            path = settings.data_path / "data" / "brouter" / gpx_url.removeprefix("/api/brouter/")
        elif gpx_url.startswith("/api/gpx/uploads/"):
            path = settings.data_path / "assets" / "gpx" / "uploads" / gpx_url.removeprefix("/api/gpx/uploads/")
    return path if path is not None and path.exists() else None


def _load_flight_gps(flight: dict) -> list:
    # Strip signed-media query (?expires=&sig=) before resolving to a file path.
    gpx_url = (flight.get("gpxUrl") or "").split("?", 1)[0]
    csv_file = flight.get("csvFile") or ""

    if gpx_url:
        if gpx_url.startswith("/api/gpx/uploads/"):
            gpx_path = settings.data_path / "assets" / "gpx" / "uploads" / gpx_url.removeprefix("/api/gpx/uploads/")
        else:
            return []
        if not gpx_path.exists():
            return []
        return _sample(parse_gpx_trackpoints(gpx_path), MAX_GPS_POINTS)

    if csv_file:
        csv_path = settings.data_path / csv_file.lstrip("./")
        if not csv_path.exists():
            return []
        return _sample(parse_fr24_csv_trackpoints(csv_path), MAX_GPS_POINTS)

    return []


def _load_transport_gps(transport: dict) -> list:
    router_file = transport.get("routerFile") or transport.get("routeFile")
    # Strip signed-media query (?expires=&sig=) before resolving to a file path.
    gpx_url = (transport.get("gpxUrl") or "").split("?", 1)[0]
    if not router_file and not gpx_url:
        return []
    if router_file:
        gpx_path = settings.data_path / router_file.lstrip("./")
    elif gpx_url.startswith("/api/brouter/"):
        gpx_path = settings.data_path / "data" / "brouter" / gpx_url.removeprefix("/api/brouter/")
    elif gpx_url.startswith("/api/gpx/uploads/"):
        gpx_path = settings.data_path / "assets" / "gpx" / "uploads" / gpx_url.removeprefix("/api/gpx/uploads/")
    else:
        return []
    if not gpx_path.exists():
        return []
    return _sample(parse_gpx_trackpoints(gpx_path), MAX_GPS_POINTS)


def _build_flights(flights):
    result = []
    for f in flights:
        fc = _parse_coords(f.get("from", {}).get("coordinates"))
        tc = _parse_coords(f.get("to", {}).get("coordinates"))
        if not fc or not tc:
            continue
        gps = _load_flight_gps(f) if (f.get("gpxUrl") or f.get("csvFile")) else []
        result.append({
            "id": f.get("id"), "from": {"airport": f.get("from", {}).get("airport"), "city": f.get("from", {}).get("city"), "coordinates": fc},
            "to": {"airport": f.get("to", {}).get("airport"), "city": f.get("to", {}).get("city"), "coordinates": tc},
            "travelId": f.get("travelId"), "airline": f.get("airline"), "flightNumber": f.get("flightNumber"),
            "aircraft": f.get("aircraft"), "distance": f.get("distance"), "duration": f.get("duration"),
            "departureTime": f.get("departureTime"), "arrivalTime": f.get("arrivalTime"),
            "hasGPS": bool(gps), "gpsCoordinates": gps,
        })
    return result


def _coords_from_gpx_stats(item: dict, key: str) -> list | None:
    """Fallback: read start/end coord from gpxStats when explicit coords are missing."""
    stats = item.get("gpxStats") or {}
    coord = stats.get("startCoord") if key == "from" else stats.get("endCoord")
    if coord and len(coord) >= 2:
        try:
            return [float(coord[0]), float(coord[1])]
        except (TypeError, ValueError):
            pass
    return None


# Legacy (Polish / non-canonical English) → canonical English slug.
# Kept only to normalize any un-migrated record on read; the DB is canonical
# after backend/migrations/canonical_model.py. metro/tram stay distinct (the old
# map folded them into "bus", which silently dropped tram from the world map).
_CANONICAL_TYPES = {"train", "bus", "ferry", "metro", "tram", "taxi", "walk", "bicycle", "scooter", "cable_car", "tuk-tuk", "mixed", "other"}
_LEGACY_TO_CANONICAL = {
    "pociąg": "train", "pociag": "train", "autobus": "bus", "prom": "ferry",
    "tramwaj": "tram", "taksówka": "taxi", "taksowka": "taxi", "pieszo": "walk",
    "inne": "other", "tuk_tuk": "tuk-tuk", "cablecar": "cable_car", "bike": "bicycle",
    "mieszany": "mixed", "mieszana": "mixed",
    "walking": "walk", "foot": "walk",
}


def _normalize_type(t: str | None) -> str | None:
    if not t:
        return t
    v = str(t).strip().lower()
    if v in _LEGACY_TO_CANONICAL:
        return _LEGACY_TO_CANONICAL[v]
    return v if v in _CANONICAL_TYPES else "other"


def _build_car_trips(car_trips):
    result = []
    for c in car_trips:
        fc = _parse_coords(c.get("fromCoordinates")) or _coords_from_gpx_stats(c, "from")
        tc = _parse_coords(c.get("toCoordinates")) or _coords_from_gpx_stats(c, "to")
        gps = _load_transport_gps(c)
        # Last resort: use first/last GPS point from the loaded track
        if not fc and len(gps) > 0:
            fc = list(gps[0])
        if not tc and len(gps) > 1:
            tc = list(gps[-1])
        # Still nothing — geocode the free-text "from"/"to" address so the trip
        # still shows up (dashed, since there's no track), instead of vanishing
        # from the map entirely. Cached on disk, so only the first view per
        # address pays the Nominatim round-trip.
        if not fc and isinstance(c.get("from"), str):
            fc = geocoding_service.geocode(c["from"])
        if not tc and isinstance(c.get("to"), str):
            tc = geocoding_service.geocode(c["to"])
        if not fc or not tc:
            continue
        result.append({
            "id": c.get("id"), "from": c.get("from"), "to": c.get("to"),
            "fromCoordinates": fc, "toCoordinates": tc, "distance": c.get("distance"),
            "duration": c.get("duration"), "date": c.get("date") or c.get("departureTime"),
            "vehicle": c.get("vehicle"), "travelId": c.get("travelId"), "notes": c.get("notes"),
            "hasGPS": len(gps) > 1, "gpsCoordinates": gps,
        })
    return result


def _build_transports(transports):
    result = []
    for t in transports:
        fc = _parse_coords(t.get("fromCoordinates")) or _coords_from_gpx_stats(t, "from")
        tc = _parse_coords(t.get("toCoordinates")) or _coords_from_gpx_stats(t, "to")
        gps = _load_transport_gps(t)
        if not fc and len(gps) > 0:
            fc = list(gps[0])
        if not tc and len(gps) > 1:
            tc = list(gps[-1])
        # Same free-text geocoding fallback as car trips — see _build_car_trips.
        if not fc and isinstance(t.get("from"), str):
            fc = geocoding_service.geocode(t["from"])
        if not tc and isinstance(t.get("to"), str):
            tc = geocoding_service.geocode(t["to"])
        if not fc or not tc:
            continue
        result.append({
            "id": t.get("id"), "type": _normalize_type(t.get("type")), "from": t.get("from"), "to": t.get("to"),
            "fromCoordinates": fc, "toCoordinates": tc, "distance": t.get("distance"),
            "duration": t.get("duration"), "departureTime": t.get("departureTime"),
            "travelId": t.get("travelId"), "hasGPS": len(gps) > 1, "gpsCoordinates": gps,
            "price": t.get("price"), "currency": t.get("currency"), "notes": t.get("notes"),
        })
    return result


def _build_acc_pins(accs):
    result = []
    for acc in accs:
        coords = _parse_coords(acc.get("coordinates")) or (
            geocoding_service.geocode(acc["coordinates"]) if isinstance(acc.get("coordinates"), str) else None
        )
        if not coords:
            continue
        result.append({
            "id": acc.get("id"),
            "name": acc.get("name"), "city": acc.get("city"), "coordinates": coords,
            "travelId": acc.get("travelId"), "travelName": acc.get("travelName"),
            "checkIn": effective_checkin(acc) or None, "checkOut": effective_checkout(acc) or None,
            "price": acc.get("price"), "currency": acc.get("currency"),
            "beds": acc.get("beds"), "wifi": acc.get("wifi"),
            "photos": (acc.get("photos") or [])[:3],
        })
    return result


def _build_activities(expense_items, travel_names):
    activities, restaurants, attractions = [], [], []
    for entry in expense_items:
        if entry.get("kind") != "activity":
            continue
        coords = _parse_coords(entry.get("coordinates"))
        if not coords:
            continue
        item = {
            "id": entry.get("id"),
            "name": entry.get("name") or entry.get("description"), "coordinates": coords,
            "date": entry.get("date"), "category": entry.get("category"),
            "subcategory": entry.get("subcategory"),
            "price": entry.get("price") or entry.get("amount"),
            "currency": entry.get("currency"),
            "location": entry.get("location") or entry.get("address"),
            "notes": entry.get("notes"),
            "travelId": entry.get("travelId"), "travelName": travel_names.get(entry.get("travelId"), ""),
        }
        cat = (entry.get("category") or "").lower()
        if cat == "jedzenie":
            restaurants.append(item)
        elif cat == "atrakcje":
            attractions.append(item)
        else:
            activities.append(item)
    return {"activities": activities, "restaurants": restaurants, "attractions": attractions}


def _build_photo_pins(photos):
    result = []
    for p in photos:
        coords = _parse_coords(p.get("coordinates"))
        if coords:
            result.append({"id": p.get("id"), "coordinates": coords, "thumbnailPath": p.get("thumbnailPath"),
                           "location": p.get("location"), "title": p.get("title"), "date": p.get("date"), "travelId": p.get("travelId")})
    return result


def _build_souvenirs(expense_items):
    result = []
    for s in expense_items:
        if s.get("kind") != "purchase":
            continue
        coords = _parse_coords(s.get("coordinates"))
        if coords:
            result.append({"id": s.get("id"), "name": s.get("name"), "coordinates": coords, "date": s.get("date"),
                           "type": s.get("category"), "location": s.get("location"), "price": s.get("price"),
                           "currency": s.get("currency"), "travelId": s.get("travelId"), "thumbnailPath": s.get("thumbnailPath")})
    return result


@router.get("/world")
async def get_world_map_data(
    year: Optional[int] = Query(None),
    travel_id: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
):
    ds = get_data_service(current_user.id)
    travels = ds.travels
    if year:
        travels = [t for t in travels if (t.get("startDate") or "").startswith(str(year))]
    if travel_id:
        travels = [t for t in travels if t.get("id") == travel_id]
    ids = {t["id"] for t in travels}

    flights = _build_flights([f for f in ds.flights if f.get("travelId") in ids])
    car_trips = _build_car_trips([c for c in ds.car_trips if c.get("travelId") in ids])
    others = _build_transports([t for t in ds.other_transports if t.get("travelId") in ids])
    photo_pins = _build_photo_pins([p for p in ds.photos if p.get("travelId") in ids])
    # Frames linked from the NAS show up on the same layer — the ones without
    # a GPS fix are simply not returned (map_pins filters on coordinates).
    photo_pins += library_service.map_pins(get_effective_user_id(current_user.id), ids)
    acc_pins = _build_acc_pins([a for a in ds.get_accommodations() if a.get("travelId") in ids])
    expense_items = [e for e in ds.expense_items if e.get("travelId") in ids]
    act = _build_activities(expense_items, {t["id"]: t["name"] for t in travels})
    souvenirs = _build_souvenirs(expense_items)
    cities = [{"miasto": m["city"], "kraj": m["country"], "daty": m["dates"],
               "travelId": t["id"], "travelName": t["name"]}
              for t in travels for m in visited_cities(t)]
    countries = sorted({c for t in travels for c in t.get("countries", [])})

    return {"cities": cities, "flights": flights, "flightArcs": flights, "carTrips": car_trips,
            "otherTransports": others, "photoPins": photo_pins, "accommodationPins": acc_pins,
            "activities": act["activities"], "restaurants": act["restaurants"],
            "attractions": act["attractions"], "souvenirs": souvenirs, "visitedCountries": countries}


@router.get("/travel/{travel_id}")
async def get_travel_map_data(travel_id: str, current_user: User = Depends(get_current_user)):
    ds = get_data_service(current_user.id)
    travel = ds.get_travel_by_id(travel_id)
    if not travel:
        raise HTTPException(404, "Travel not found")

    flights = _build_flights(ds.get_flights_by_travel_id(travel_id))
    car_trips = _build_car_trips(ds.get_car_trips_by_travel_id(travel_id))
    others = _build_transports(ds.get_other_transports_by_travel_id(travel_id))
    photo_pins = _build_photo_pins(ds.get_photos_by_travel_id(travel_id))
    photo_pins += library_service.map_pins(get_effective_user_id(current_user.id), {travel_id})
    acc_pins = _build_acc_pins([{**acc, "travelId": travel["id"], "travelName": travel["name"]} for acc in travel.get("accommodation", [])])
    expense_items = ds.get_expense_items_by_travel_id(travel_id)
    act = _build_activities(expense_items, {travel_id: travel["name"]})
    souvenirs = _build_souvenirs(expense_items)
    cities = [{"miasto": m["city"], "kraj": m["country"], "daty": m["dates"]} for m in visited_cities(travel)]

    return {"cities": cities, "flights": flights, "flightArcs": flights, "carTrips": car_trips,
            "otherTransports": others, "photoPins": photo_pins, "accommodationPins": acc_pins,
            "activities": act["activities"], "restaurants": act["restaurants"],
            "attractions": act["attractions"], "souvenirs": souvenirs}
