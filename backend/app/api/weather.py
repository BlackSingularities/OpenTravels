import urllib.request
import urllib.parse
import json
from datetime import date, datetime
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException

from ..dependencies import get_current_user
from ..services.user_service import User
from ..services.data_service import get_data_service
from ..services.geocoding_service import geocoding_service
from ..services.canonical import effective_checkin, effective_checkout

router = APIRouter(prefix="/api/weather", tags=["weather"])

# In-memory cache: (travel_id) → list of weather days
_weather_cache: dict[str, list] = {}

WMO_CODES = {
    0: {"icon": "sun", "desc": "Słonecznie"},
    1: {"icon": "cloud-sun", "desc": "Lekkie chmury"},
    2: {"icon": "cloud-sun", "desc": "Częściowe zachmurzenie"},
    3: {"icon": "cloud", "desc": "Pochmurno"},
    45: {"icon": "smog", "desc": "Mgła"},
    48: {"icon": "smog", "desc": "Mgła"},
    51: {"icon": "cloud-rain", "desc": "Lekka mżawka"},
    53: {"icon": "cloud-rain", "desc": "Mżawka"},
    55: {"icon": "cloud-rain", "desc": "Gęsta mżawka"},
    61: {"icon": "cloud-rain", "desc": "Lekki deszcz"},
    63: {"icon": "cloud-rain", "desc": "Deszcz"},
    65: {"icon": "cloud-rain", "desc": "Silny deszcz"},
    71: {"icon": "snowflake", "desc": "Lekki śnieg"},
    73: {"icon": "snowflake", "desc": "Śnieg"},
    75: {"icon": "snowflake", "desc": "Silny śnieg"},
    80: {"icon": "cloud-rain", "desc": "Przelotny deszcz"},
    81: {"icon": "cloud-rain", "desc": "Przelotny deszcz"},
    82: {"icon": "cloud-bolt", "desc": "Ulewa"},
    95: {"icon": "cloud-bolt", "desc": "Burza"},
    96: {"icon": "cloud-bolt", "desc": "Burza z gradem"},
    99: {"icon": "cloud-bolt", "desc": "Burza z gradem"},
}


def _fetch_open_meteo(lat: float, lon: float, start: str, end: str) -> list:
    today = date.today().isoformat()
    if end < today:
        # Fully in the past — use historical archive
        url = (
            f"https://archive-api.open-meteo.com/v1/archive"
            f"?latitude={lat}&longitude={lon}"
            f"&start_date={start}&end_date={end}"
            f"&daily=temperature_2m_max,temperature_2m_min,weathercode&timezone=auto"
        )
    elif start <= today:
        # Ongoing — use forecast for remaining days (forecast has max 16 days ahead)
        url = (
            f"https://api.open-meteo.com/v1/forecast"
            f"?latitude={lat}&longitude={lon}"
            f"&start_date={today}&end_date={end}"
            f"&daily=temperature_2m_max,temperature_2m_min,weathercode&timezone=auto"
        )
    else:
        # Fully in the future
        url = (
            f"https://api.open-meteo.com/v1/forecast"
            f"?latitude={lat}&longitude={lon}"
            f"&start_date={start}&end_date={end}"
            f"&daily=temperature_2m_max,temperature_2m_min,weathercode&timezone=auto"
        )
    req = urllib.request.Request(url, headers={"User-Agent": "Travels2.0/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode())
    except Exception:
        return []

    daily = data.get("daily", {})
    times = daily.get("time", [])
    t_max = daily.get("temperature_2m_max", [])
    t_min = daily.get("temperature_2m_min", [])
    codes = daily.get("weathercode", [])

    results = []
    for i, d in enumerate(times):
        code = int(codes[i]) if i < len(codes) and codes[i] is not None else -1
        wmo = WMO_CODES.get(code, {"icon": "temperature", "desc": "Brak danych"})
        results.append({
            "date": d,
            "tempMax": round(t_max[i]) if i < len(t_max) and t_max[i] is not None else None,
            "tempMin": round(t_min[i]) if i < len(t_min) and t_min[i] is not None else None,
            "icon": wmo["icon"],
            "description": wmo["desc"],
        })
    return results


def _get_coords(acc: dict) -> Optional[list]:
    from ..api.map import _parse_coords
    coords = _parse_coords(acc.get("coordinates"))
    if coords:
        return coords
    raw = acc.get("coordinates")
    if raw and isinstance(raw, str):
        return geocoding_service.geocode(raw)
    return None


@router.get("/travel/{travel_id}")
async def get_travel_weather(travel_id: str, current_user: User = Depends(get_current_user)):
    cache_key = f"{current_user.id}:{travel_id}"
    if cache_key in _weather_cache:
        return _weather_cache[cache_key]

    travel = get_data_service(current_user.id).get_travel_by_id(travel_id)
    if not travel:
        raise HTTPException(status_code=404, detail="Travel not found")

    accommodations = travel.get("accommodation", [])
    if not accommodations:
        return []

    result: dict[str, dict] = {}

    for acc in accommodations:
        coords = _get_coords(acc)
        if not coords:
            continue
        check_in = (effective_checkin(acc) or "")[:10]
        check_out = (effective_checkout(acc) or "")[:10]
        if not check_in or not check_out:
            continue

        city = acc.get("city") or ""
        days = _fetch_open_meteo(coords[0], coords[1], check_in, check_out)
        for day in days:
            d = day["date"]
            if d not in result:
                result[d] = {**day, "city": city}

    sorted_result = sorted(result.values(), key=lambda x: x["date"])
    _weather_cache[cache_key] = sorted_result
    return sorted_result
