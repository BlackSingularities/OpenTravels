from fastapi import APIRouter, Depends, HTTPException, Query
from typing import Optional

from ..dependencies import get_current_user
from ..services.user_service import User, get_effective_user_id
from ..services import library_service
from ..services.data_service import get_data_service
from ..services.timeline_builder import build_timeline
from ..services.expense_aggregator import build_all_expenses
from ..services.currency_service import currency_service
from ..services.media_security import sign_media_url
from ..services.travel_summary_service import build_metrics as build_summary_metrics
from ..services.geocoding_service import geocoding_service
from .transport import _add_car_pln, _load_flight_gps, _load_transport_gps
from .accommodations import _normalize_accommodation
from ..instance import main_currency


def _resolve_legacy_gpx(item: dict) -> dict:
    """No-op kept for compatibility — legacy fields removed by migration."""
    return item


def _rewrite_ticket(path: str) -> str:
    if not path:
        return path
    p = path.replace("\\", "/")
    prefix = "./data/tickets/"
    if p.startswith(prefix):
        return sign_media_url(f"/api/tickets/{p[len(prefix):]}")
    if "/data/tickets/" in p:
        return sign_media_url(f"/api/tickets/{p.split('/data/tickets/')[-1]}")
    return p


def _add_pln(item: dict, amount_key: str = "price", date_key: str = "departureTime") -> dict:
    try:
        amount = float(item.get(amount_key)) if item.get(amount_key) is not None else None
    except (TypeError, ValueError):
        amount = None
    currency = item.get("currency", main_currency())
    date = (item.get(date_key) or item.get("date") or item.get("checkIn") or "")[:10] or None
    result = {**item}
    existing_pln = item.get("pricePln")
    if existing_pln is not None:
        try:
            result["pricePln"] = float(existing_pln)
        except (TypeError, ValueError):
            result["pricePln"] = existing_pln
    elif amount and currency and currency.upper() != main_currency():
        result["pricePln"] = currency_service.convert_to_pln(amount, currency, date)
    else:
        result["pricePln"] = amount
    tf = result.get("ticketFile")
    if isinstance(tf, list):
        result["ticketFile"] = [_rewrite_ticket(t) for t in tf if t]
    elif isinstance(tf, str) and tf:
        result["ticketFile"] = [_rewrite_ticket(tf)]
    return result


router = APIRouter(prefix="/api/travels", tags=["travels"])


def _num(value) -> float:
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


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


def _travel_summary(
    t: dict,
    flights: list,
    photo_count: int,
    other_transports: list | None = None,
    activity_count: int = 0,
    expense_count: int = 0,
) -> dict:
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
            gps = _load_flight_gps(f)
            arc = {"from": fc, "to": tc, "type": "flight"}
            if len(gps) > 1:
                arc["gpsPoints"] = gps
            map_arcs.append(arc)

    for tr in (other_transports or []):
        fc = _parse_coords(tr.get("fromCoordinates"))
        tc = _parse_coords(tr.get("toCoordinates"))
        gps = _load_transport_gps(tr)
        if not fc:
            stats = tr.get("gpxStats") or {}
            sc = stats.get("startCoord")
            if sc and len(sc) >= 2:
                try:
                    fc = [float(sc[0]), float(sc[1])]
                except (TypeError, ValueError):
                    pass
            if not fc and len(gps) > 0:
                fc = list(gps[0])
        if not tc:
            stats = tr.get("gpxStats") or {}
            ec = stats.get("endCoord")
            if ec and len(ec) >= 2:
                try:
                    tc = [float(ec[0]), float(ec[1])]
                except (TypeError, ValueError):
                    pass
            if not tc and len(gps) > 1:
                tc = list(gps[-1])
        # Still nothing — geocode the free-text "from"/"to" address so the trip
        # still shows up (dashed, since there's no track) instead of vanishing
        # from the dashboard/overview mini-maps. Cached on disk (see
        # geocoding_service), so only the first view per address is slow.
        if not fc and isinstance(tr.get("from"), str):
            fc = geocoding_service.geocode(tr["from"])
        if not tc and isinstance(tr.get("to"), str):
            tc = geocoding_service.geocode(tr["to"])
        if fc and tc:
            arc = {"from": fc, "to": tc, "type": tr.get("type") or "other"}
            if len(gps) > 1:
                arc["gpsPoints"] = gps
            map_arcs.append(arc)

    # Dominant transport mode by km
    _TYPE_MAP = {
        "car": "car", "train": "train", "bus": "bus", "ferry": "ferry",
        "metro": "metro", "tram": "tram", "bicycle": "bicycle",
    }
    km_by_mode: dict[str, float] = {}
    travel_minutes = 0.0
    for f in flights:
        km = float(f.get("distance") or 0)
        km_by_mode["flight"] = km_by_mode.get("flight", 0) + km
        travel_minutes += _num(f.get("duration") or (f.get("gpxStats") or {}).get("durationMin"))
    for tr in (other_transports or []):
        raw_type = tr.get("type") or "other"
        mode = _TYPE_MAP.get(raw_type, "other")
        km = float(tr.get("distance") or (tr.get("gpxStats") or {}).get("distanceKm") or 0)
        km_by_mode[mode] = km_by_mode.get(mode, 0) + km
        travel_minutes += _num(tr.get("duration") or (tr.get("gpxStats") or {}).get("durationMin"))
    main_mode: str | None = None
    if km_by_mode:
        if max(km_by_mode.values()) > 0:
            main_mode = max(km_by_mode, key=lambda k: km_by_mode[k])
        else:
            # No km data — use count
            counts: dict[str, int] = {"flight": len(flights)}
            for tr in (other_transports or []):
                mode = _TYPE_MAP.get(tr.get("type") or "other", "other")
                counts[mode] = counts.get(mode, 0) + 1
            if any(v > 0 for v in counts.values()):
                main_mode = max(counts, key=lambda k: counts[k])

    return {
        "id": t["id"], "name": t["name"], "description": t.get("description"),
        "startDate": start, "endDate": end,
        "coverImage": t.get("coverImage"),
        "coverThumbnail": t.get("coverThumbnail") or t.get("cover-thumbnail"),
        "countries": t.get("countries", []), "participants": t.get("participants", []),
        "durationDays": days, "accommodationCount": len(t.get("accommodation", [])),
        "timelineCount": activity_count, "citiesCount": len(t.get("visitedCities") or t.get("odwiedzone_miasta") or []),
        "tags": t.get("tags", []), "flightCount": len(flights), "photoCount": photo_count,
        "expenseCount": expense_count,
        "totalDistanceKm": round(sum(km_by_mode.values()), 1),
        "transportCount": len(flights) + len(other_transports or []),
        "travelTimeMinutes": int(round(travel_minutes)),
        "mapArcs": map_arcs, "mainTransportMode": main_mode,
    }


@router.get("")
async def list_travels(
    country: Optional[str] = Query(None),
    year: Optional[int] = Query(None),
    search: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
):
    ds = get_data_service(current_user.id)
    travels = ds.travels
    if country:
        travels = [t for t in travels if country in t.get("countries", [])]
    if year:
        travels = [t for t in travels if t.get("startDate", "").startswith(str(year))]
    if search:
        q = search.lower()
        travels = [t for t in travels if q in t.get("name", "").lower()
                   or any(q in c.lower() for c in t.get("countries", []))]

    flights_by_travel: dict[str, list] = {}
    for f in ds.flights:
        tid = f.get("travelId")
        if tid:
            flights_by_travel.setdefault(tid, []).append(f)

    photos_by_travel: dict[str, int] = {}
    for p in ds.photos:
        tid = p.get("travelId")
        if tid:
            photos_by_travel[tid] = photos_by_travel.get(tid, 0) + 1

    other_by_travel: dict[str, list] = {}
    for tr in [*[{**c, "type": c.get("type") or "car"} for c in ds.car_trips], *ds.other_transports]:
        tid = tr.get("travelId")
        if tid:
            other_by_travel.setdefault(tid, []).append(tr)

    activities_by_travel: dict[str, int] = {}
    for e in ds.expense_items:
        if e.get("kind") == "activity":
            tid = e.get("travelId")
            if tid:
                activities_by_travel[tid] = activities_by_travel.get(tid, 0) + 1

    expense_counts_by_travel: dict[str, int] = {}
    all_expenses = build_all_expenses(ds.travels, ds.flights, ds.car_trips, ds.other_transports, ds.expense_items)
    for expense in all_expenses:
        tid = expense.get("travelId")
        if tid:
            expense_counts_by_travel[tid] = expense_counts_by_travel.get(tid, 0) + 1

    return [_travel_summary(t, flights_by_travel.get(t["id"], []), photos_by_travel.get(t["id"], 0),
                            other_by_travel.get(t["id"], []), activities_by_travel.get(t["id"], 0),
                            expense_counts_by_travel.get(t["id"], 0))
            for t in travels]


@router.get("/meta")
async def travels_meta(current_user: User = Depends(get_current_user)):
    ds = get_data_service(current_user.id)
    countries = sorted({c for t in ds.travels for c in t.get("countries", [])})
    years = sorted({t["startDate"][:4] for t in ds.travels if t.get("startDate")}, reverse=True)
    return {"countries": countries, "years": years}


@router.get("/{travel_id}")
async def get_travel(travel_id: str, current_user: User = Depends(get_current_user)):
    travel = get_data_service(current_user.id).get_travel_by_id(travel_id)
    if not travel:
        raise HTTPException(404, "Travel not found")
    return travel


@router.get("/{travel_id}/plan-view")
async def get_plan_view(travel_id: str, current_user: User = Depends(get_current_user)):
    """The plan visualisation plus the trip's facts and ticket links for records the plan points at."""
    from ..services import plan_view_service as view_svc
    from ..database import db
    import json as _json

    user_id = get_effective_user_id(current_user.id)
    try:
        facts = view_svc.trip_facts(user_id, travel_id)
        view = view_svc.get_view(user_id, travel_id)
    except LookupError:
        raise HTTPException(status_code=404, detail="Travel not found")
    tickets = {}
    with db() as conn:
        for table in ("flights", "other_transports"):
            for (data,) in conn.execute(f"SELECT data FROM {table} WHERE travel_id = ? AND user_id = ?", (travel_id, user_id)):
                rec = _json.loads(data)
                urls = [u for u in rec.get("ticketUrls") or [] if isinstance(u, str) and u.startswith("/api/")]
                if urls:
                    tickets[rec.get("id")] = [sign_media_url(u) for u in urls]
    return {"view": view, "facts": facts, "tickets": tickets}


@router.get("/{travel_id}/timeline")
async def get_travel_timeline(travel_id: str, current_user: User = Depends(get_current_user)):
    ds = get_data_service(current_user.id)
    travel = ds.get_travel_by_id(travel_id)
    if not travel:
        raise HTTPException(404, "Travel not found")
    return build_timeline(travel, ds.get_flights_by_travel_id(travel_id),
                          ds.get_car_trips_by_travel_id(travel_id),
                          ds.get_other_transports_by_travel_id(travel_id),
                          ds.get_expense_items_by_travel_id(travel_id))


@router.get("/{travel_id}/photos")
async def get_travel_photos(travel_id: str, current_user: User = Depends(get_current_user)):
    photos = [{**p, "source": "upload"} for p in get_data_service(current_user.id).get_photos_by_travel_id(travel_id)]
    # Frames linked from the NAS whose date falls inside the trip (or that were
    # assigned to it by hand) — pointers only, the files stay on the share.
    library, _ = library_service.query_items(
        get_effective_user_id(current_user.id), travel_id=travel_id, order="date_asc"
    )
    # chronologically by the real moment (camera = Polish time, phone = local) — services/photo_time.py
    from ..services.photo_time import chronological
    return chronological(photos + library)


@router.get("/{travel_id}/expenses")
async def get_travel_expenses(travel_id: str, current_user: User = Depends(get_current_user)):
    ds = get_data_service(current_user.id)
    travel = ds.get_travel_by_id(travel_id)
    if not travel:
        raise HTTPException(404, "Travel not found")
    return build_all_expenses([travel], ds.get_flights_by_travel_id(travel_id),
                              ds.get_car_trips_by_travel_id(travel_id),
                              ds.get_other_transports_by_travel_id(travel_id),
                              ds.get_expense_items_by_travel_id(travel_id),
                              with_source=True)


@router.get("/{travel_id}/transport")
async def get_travel_transport(travel_id: str, current_user: User = Depends(get_current_user)):
    ds = get_data_service(current_user.id)
    return {
        "flights": ds.attach_linked_attraction_info(
            [_add_pln(_resolve_legacy_gpx(f)) for f in ds.get_flights_by_travel_id(travel_id)]
        ),
        "carTrips": ds.attach_linked_attraction_info(
            [_add_car_pln(_resolve_legacy_gpx(t)) for t in ds.get_car_trips_by_travel_id(travel_id)]
        ),
        "other": ds.attach_linked_attraction_info(
            [_add_pln(_resolve_legacy_gpx(t)) for t in ds.get_other_transports_by_travel_id(travel_id)]
        ),
    }


@router.get("/{travel_id}/expense-items")
async def get_travel_expense_items(travel_id: str, current_user: User = Depends(get_current_user)):
    return [_add_pln(e, date_key="date") for e in get_data_service(current_user.id).get_expense_items_by_travel_id(travel_id)]


@router.get("/{travel_id}/summary-metrics")
async def get_travel_summary_metrics(travel_id: str, current_user: User = Depends(get_current_user)):
    """Counted facts backing the "Podsumowanie" tab — costs, distances, cities, days.

    Also the factual input for AI generation: the model gets these numbers rather
    than deriving (and misreporting) them itself.
    """
    metrics = build_summary_metrics(current_user.id, travel_id)
    if not metrics:
        raise HTTPException(404, "Travel not found")
    return metrics


@router.get("/{travel_id}/accommodations")
async def get_travel_accommodations(travel_id: str, current_user: User = Depends(get_current_user)):
    ds = get_data_service(current_user.id)
    travel = ds.get_travel_by_id(travel_id)
    if not travel:
        raise HTTPException(404, "Travel not found")
    return [_add_pln(_normalize_accommodation({
                **acc,
                "travelId": travel_id,
                "travelName": travel["name"],
                "travelCountries": travel.get("countries", []),
            }), date_key="checkIn")
            for acc in travel.get("accommodation", [])]
