import urllib.request
import urllib.parse
import json
from datetime import date, datetime
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException

from .. import i18n
from ..config import USER_AGENT
from ..dependencies import get_current_user
from ..services.user_service import User
from ..services.data_service import get_data_service
from ..services.geocoding_service import geocoding_service
from ..services.canonical import effective_checkin, effective_checkout

router = APIRouter(prefix="/api/weather", tags=["weather"])

# In-memory cache: (travel_id) → list of weather days
_weather_cache: dict[str, list] = {}

WMO_CODES = {
    0: {"icon": "clear", "desc": "Słonecznie"},
    1: {"icon": "mostly-sunny", "desc": "Przeważnie słonecznie"},
    2: {"icon": "partly-cloudy", "desc": "Częściowe zachmurzenie"},
    3: {"icon": "overcast", "desc": "Pochmurno"},
    45: {"icon": "fog", "desc": "Mgła"},
    48: {"icon": "fog", "desc": "Mgła osadzająca szadź"},
    51: {"icon": "drizzle", "desc": "Lekka mżawka"},
    53: {"icon": "drizzle", "desc": "Mżawka"},
    55: {"icon": "heavy-drizzle", "desc": "Gęsta mżawka"},
    56: {"icon": "sleet", "desc": "Lekka marznąca mżawka"},
    57: {"icon": "sleet", "desc": "Marznąca mżawka"},
    61: {"icon": "rain", "desc": "Lekki deszcz"},
    63: {"icon": "rain", "desc": "Deszcz"},
    65: {"icon": "heavy-rain", "desc": "Silny deszcz"},
    66: {"icon": "sleet", "desc": "Lekki marznący deszcz"},
    67: {"icon": "sleet", "desc": "Silny marznący deszcz"},
    71: {"icon": "snow", "desc": "Lekki śnieg"},
    73: {"icon": "snow", "desc": "Śnieg"},
    75: {"icon": "heavy-snow", "desc": "Silny śnieg"},
    77: {"icon": "snow", "desc": "Ziarenka śniegu"},
    80: {"icon": "showers", "desc": "Lekki przelotny deszcz"},
    81: {"icon": "showers", "desc": "Przelotny deszcz"},
    82: {"icon": "heavy-rain", "desc": "Gwałtowna ulewa"},
    85: {"icon": "snow-showers", "desc": "Przelotny śnieg"},
    86: {"icon": "heavy-snow", "desc": "Silna śnieżyca"},
    95: {"icon": "thunderstorm", "desc": "Burza"},
    96: {"icon": "hail", "desc": "Burza z lekkim gradem"},
    99: {"icon": "hail", "desc": "Burza z silnym gradem"},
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
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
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
            "description": i18n.translate(wmo["desc"]),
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
