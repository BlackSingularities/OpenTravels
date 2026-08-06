"""Free third-party context used by the travel summary and the trip planner.

Every request goes out **in English** — Wikipedia/Wikivoyage articles are far
richer in English and Open-Meteo/REST Countries are language-neutral. The raw
English text is handed to the model, which writes the Polish output; short
labels and enums stay Polish because they come from our own code.

All calls are cached in the `external_cache` table with a per-source TTL, so
repeated generations for the same city cost nothing and OSM/Wikimedia usage
policies stay respected. Every fetcher degrades gracefully: on error or rate
limit it returns an empty result and the caller carries on without that source.
"""
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from threading import Lock
from typing import Any, Optional

from ..database import db

USER_AGENT = "Travels2.0/1.0 (+https://github.com/OpenTravels; personal travel journal)"
DEFAULT_TIMEOUT = 12

# Per-source cache lifetime. Climate normals and country facts barely move;
# encyclopaedia text and POIs change slowly; a weather forecast goes stale fast.
TTL_SECONDS = {
    "climate": 30 * 24 * 3600,
    "weather": 6 * 3600,
    "country": 30 * 24 * 3600,
    "wiki": 7 * 24 * 3600,
    "wikivoyage": 7 * 24 * 3600,
    "poi": 7 * 24 * 3600,
}

# Overpass is a volunteer-run service with strict fair-use expectations.
_OVERPASS_MIN_INTERVAL = 2.0
_overpass_lock = Lock()
_overpass_last_call = 0.0


# ── cache ───────────────────────────────────────────────────────────────────

def _cache_get(key: str, ttl_seconds: int) -> Optional[Any]:
    with db() as conn:
        row = conn.execute("SELECT value, fetched_at FROM external_cache WHERE key = ?", (key,)).fetchone()
    if not row:
        return None
    try:
        fetched = datetime.fromisoformat(row["fetched_at"])
    except (TypeError, ValueError):
        return None
    if fetched.tzinfo is None:
        fetched = fetched.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) - fetched > timedelta(seconds=ttl_seconds):
        return None
    try:
        return json.loads(row["value"])
    except json.JSONDecodeError:
        return None


def _cache_put(key: str, value: Any) -> None:
    with db() as conn:
        conn.execute(
            "INSERT INTO external_cache (key, value, fetched_at) VALUES (?, ?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value, fetched_at = excluded.fetched_at",
            (key, json.dumps(value, ensure_ascii=False), datetime.now(timezone.utc).isoformat()),
        )


def _cached(source: str, key: str, producer) -> Any:
    """Run `producer` unless a fresh cached value exists. Failures are not cached."""
    full_key = f"{source}:{key}"
    hit = _cache_get(full_key, TTL_SECONDS.get(source, 24 * 3600))
    if hit is not None:
        return hit
    value = producer()
    if value:
        _cache_put(full_key, value)
    return value


# ── HTTP ────────────────────────────────────────────────────────────────────

def _get_json(url: str, timeout: int = DEFAULT_TIMEOUT, data: Optional[bytes] = None) -> Optional[Any]:
    req = urllib.request.Request(
        url,
        data=data,
        headers={"User-Agent": USER_AGENT, "Accept": "application/json", "Accept-Language": "en"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8", errors="replace"))
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, OSError):
        return None


# ── Open-Meteo: climate normals + actual weather ────────────────────────────

_MONTH_NAMES_PL = [
    "styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec",
    "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień",
]


def climate_normals(lat: float, lon: float, years: int = 10) -> list[dict]:
    """Monthly averages from the Open-Meteo archive: temps, precipitation, rainy days."""
    end_year = datetime.now(timezone.utc).year - 1
    start_year = end_year - max(1, years) + 1
    key = f"{lat:.2f},{lon:.2f}:{start_year}-{end_year}"

    def fetch() -> list[dict]:
        params = urllib.parse.urlencode({
            "latitude": f"{lat:.4f}",
            "longitude": f"{lon:.4f}",
            "start_date": f"{start_year}-01-01",
            "end_date": f"{end_year}-12-31",
            "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum",
            "timezone": "UTC",
        })
        data = _get_json(f"https://archive-api.open-meteo.com/v1/archive?{params}", timeout=25)
        daily = (data or {}).get("daily") or {}
        dates = daily.get("time") or []
        if not dates:
            return []

        buckets: dict[int, dict[str, list]] = {m: {"max": [], "min": [], "precip": [], "rainy": 0, "days": 0} for m in range(1, 13)}
        for i, day in enumerate(dates):
            try:
                month = int(day[5:7])
            except (ValueError, IndexError):
                continue
            bucket = buckets[month]
            bucket["days"] += 1
            for src, dest in (("temperature_2m_max", "max"), ("temperature_2m_min", "min"), ("precipitation_sum", "precip")):
                value = (daily.get(src) or [None] * len(dates))[i]
                if value is not None:
                    bucket[dest].append(value)
            precip = (daily.get("precipitation_sum") or [None] * len(dates))[i]
            if precip is not None and precip >= 1.0:
                bucket["rainy"] += 1

        span = max(1, end_year - start_year + 1)
        out = []
        for month in range(1, 13):
            bucket = buckets[month]
            if not bucket["days"]:
                continue
            out.append({
                "month": month,
                "monthName": _MONTH_NAMES_PL[month - 1],
                "tempMax": round(sum(bucket["max"]) / len(bucket["max"]), 1) if bucket["max"] else None,
                "tempMin": round(sum(bucket["min"]) / len(bucket["min"]), 1) if bucket["min"] else None,
                "precipMm": round(sum(bucket["precip"]) / span, 1) if bucket["precip"] else None,
                "rainyDays": round(bucket["rainy"] / span, 1),
            })
        return out

    return _cached("climate", key, fetch) or []


def weather_for_dates(lat: float, lon: float, start_date: str, end_date: str) -> list[dict]:
    """Actual daily weather for a past date range (what the trip really had)."""
    key = f"{lat:.2f},{lon:.2f}:{start_date}:{end_date}"

    def fetch() -> list[dict]:
        params = urllib.parse.urlencode({
            "latitude": f"{lat:.4f}",
            "longitude": f"{lon:.4f}",
            "start_date": start_date,
            "end_date": end_date,
            "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum",
            "timezone": "auto",
        })
        data = _get_json(f"https://archive-api.open-meteo.com/v1/archive?{params}")
        daily = (data or {}).get("daily") or {}
        dates = daily.get("time") or []
        return [
            {
                "date": day,
                "tempMax": (daily.get("temperature_2m_max") or [])[i] if i < len(daily.get("temperature_2m_max") or []) else None,
                "tempMin": (daily.get("temperature_2m_min") or [])[i] if i < len(daily.get("temperature_2m_min") or []) else None,
                "precipMm": (daily.get("precipitation_sum") or [])[i] if i < len(daily.get("precipitation_sum") or []) else None,
            }
            for i, day in enumerate(dates)
        ]

    return _cached("climate", key, fetch) or []


def forecast(lat: float, lon: float, days: int = 14) -> list[dict]:
    """Upcoming weather — only meaningful for trips starting within ~16 days."""
    key = f"{lat:.2f},{lon:.2f}:{min(days, 16)}"

    def fetch() -> list[dict]:
        params = urllib.parse.urlencode({
            "latitude": f"{lat:.4f}",
            "longitude": f"{lon:.4f}",
            "daily": "temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code",
            "forecast_days": min(max(days, 1), 16),
            "timezone": "auto",
        })
        data = _get_json(f"https://api.open-meteo.com/v1/forecast?{params}")
        daily = (data or {}).get("daily") or {}
        dates = daily.get("time") or []
        return [
            {
                "date": day,
                "tempMax": (daily.get("temperature_2m_max") or [])[i] if i < len(daily.get("temperature_2m_max") or []) else None,
                "tempMin": (daily.get("temperature_2m_min") or [])[i] if i < len(daily.get("temperature_2m_min") or []) else None,
                "precipMm": (daily.get("precipitation_sum") or [])[i] if i < len(daily.get("precipitation_sum") or []) else None,
                "weatherCode": (daily.get("weather_code") or [])[i] if i < len(daily.get("weather_code") or []) else None,
            }
            for i, day in enumerate(dates)
        ]

    return _cached("weather", key, fetch) or []


# ── REST Countries ──────────────────────────────────────────────────────────

def country_facts(name: str) -> dict:
    """Currency, languages, driving side, dialling code, plugs (from a static map)."""
    if not name:
        return {}
    key = name.strip().lower()

    def fetch() -> dict:
        quoted = urllib.parse.quote(name.strip())
        data = _get_json(f"https://restcountries.com/v3.1/name/{quoted}?fullText=false")
        if not isinstance(data, list) or not data:
            return {}
        entry = data[0]
        currencies = entry.get("currencies") or {}
        currency_code = next(iter(currencies), None)
        idd = entry.get("idd") or {}
        suffixes = idd.get("suffixes") or []
        return {
            "commonName": (entry.get("name") or {}).get("common"),
            "officialName": (entry.get("name") or {}).get("official"),
            "cca2": entry.get("cca2"),
            "region": entry.get("region"),
            "subregion": entry.get("subregion"),
            "capital": (entry.get("capital") or [None])[0],
            "population": entry.get("population"),
            "area": entry.get("area"),
            "languages": list((entry.get("languages") or {}).values()),
            "currencyCode": currency_code,
            "currencyName": (currencies.get(currency_code) or {}).get("name") if currency_code else None,
            "currencySymbol": (currencies.get(currency_code) or {}).get("symbol") if currency_code else None,
            "drivingSide": (entry.get("car") or {}).get("side"),
            "diallingCode": f"{idd.get('root', '')}{suffixes[0]}" if idd.get("root") and suffixes else idd.get("root"),
            "timezones": entry.get("timezones") or [],
            "flagEmoji": entry.get("flag"),
            "borders": entry.get("borders") or [],
        }

    return _cached("country", key, fetch) or {}


# ── Wikipedia / Wikivoyage ──────────────────────────────────────────────────

def wiki_summary(title: str, lang: str = "en") -> dict:
    """Lead paragraph + coordinates for a place, via the Wikipedia REST summary API."""
    if not title:
        return {}
    key = f"{lang}:{title.strip().lower()}"

    def fetch() -> dict:
        quoted = urllib.parse.quote(title.strip().replace(" ", "_"), safe="")
        data = _get_json(f"https://{lang}.wikipedia.org/api/rest_v1/page/summary/{quoted}")
        if not isinstance(data, dict) or data.get("type") == "https://mediawiki.org/wiki/HyperSwitch/errors/not_found":
            return {}
        coordinates = data.get("coordinates") or {}
        return {
            "title": data.get("title"),
            "description": data.get("description"),
            "extract": data.get("extract"),
            "url": (data.get("content_urls") or {}).get("desktop", {}).get("page"),
            "lat": coordinates.get("lat"),
            "lon": coordinates.get("lon"),
            "source": f"Wikipedia ({lang})",
        }

    return _cached("wiki", key, fetch) or {}


# Sections worth pulling from a Wikivoyage city article — the practical ones.
WIKIVOYAGE_SECTIONS = ("Understand", "Get in", "Get around", "See", "Do", "Eat", "Drink", "Buy", "Stay safe")


def wikivoyage_sections(title: str, sections: tuple[str, ...] = WIKIVOYAGE_SECTIONS) -> dict[str, str]:
    """Plain-text extracts of the named sections of an English Wikivoyage article."""
    if not title:
        return {}
    key = title.strip().lower()

    def fetch() -> dict[str, str]:
        params = urllib.parse.urlencode({
            "action": "query",
            "prop": "extracts",
            "explaintext": "1",
            "redirects": "1",
            "format": "json",
            "titles": title.strip(),
        })
        data = _get_json(f"https://en.wikivoyage.org/w/api.php?{params}", timeout=20)
        pages = ((data or {}).get("query") or {}).get("pages") or {}
        text = next((p.get("extract") or "" for p in pages.values()), "")
        if not text:
            return {}
        # The extract uses "== Heading ==" markers; split on the top level only.
        out: dict[str, str] = {}
        current: Optional[str] = None
        buffer: list[str] = []
        for line in text.splitlines():
            stripped = line.strip()
            if stripped.startswith("== ") and stripped.endswith(" =="):
                if current and buffer:
                    out[current] = "\n".join(buffer).strip()[:4000]
                heading = stripped.strip("= ").strip()
                current = heading if heading in sections else None
                buffer = []
            elif current:
                buffer.append(line)
        if current and buffer:
            out[current] = "\n".join(buffer).strip()[:4000]
        return out

    return _cached("wikivoyage", key, fetch) or {}


# ── Overpass (OpenStreetMap POIs) ───────────────────────────────────────────

_POI_FILTERS = (
    'node["tourism"~"^(museum|attraction|viewpoint|gallery|artwork|zoo|theme_park)$"]',
    'way["tourism"~"^(museum|attraction|viewpoint|gallery|zoo|theme_park)$"]',
    'node["historic"]',
    'way["historic"]',
    'node["leisure"="park"]',
    'way["leisure"="park"]',
    'node["amenity"="marketplace"]',
)


def nearby_pois(lat: float, lon: float, radius_m: int = 2500, limit: int = 40) -> list[dict]:
    """Notable OSM points around a coordinate. Empty list on any failure."""
    key = f"{lat:.3f},{lon:.3f}:{radius_m}"

    def fetch() -> list[dict]:
        global _overpass_last_call
        clauses = "".join(f"{f}(around:{radius_m},{lat:.5f},{lon:.5f});" for f in _POI_FILTERS)
        query = f"[out:json][timeout:20];({clauses});out center {limit};"
        with _overpass_lock:
            elapsed = time.monotonic() - _overpass_last_call
            if elapsed < _OVERPASS_MIN_INTERVAL:
                time.sleep(_OVERPASS_MIN_INTERVAL - elapsed)
            try:
                data = _get_json(
                    "https://overpass-api.de/api/interpreter",
                    timeout=30,
                    data=urllib.parse.urlencode({"data": query}).encode("utf-8"),
                )
            finally:
                _overpass_last_call = time.monotonic()

        out: list[dict] = []
        for element in (data or {}).get("elements", []):
            tags = element.get("tags") or {}
            name = tags.get("name:en") or tags.get("name")
            if not name:
                continue
            center = element.get("center") or {}
            out.append({
                "name": name,
                "kind": tags.get("tourism") or tags.get("historic") or tags.get("leisure") or tags.get("amenity"),
                "lat": element.get("lat") or center.get("lat"),
                "lon": element.get("lon") or center.get("lon"),
                "website": tags.get("website"),
                "wikidata": tags.get("wikidata"),
            })
            if len(out) >= limit:
                break
        return out

    return _cached("poi", key, fetch) or []


# ── composition ─────────────────────────────────────────────────────────────

def source_entry(label: str, url: str, licence: str) -> dict:
    return {"label": label, "url": url, "licence": licence}


def place_context(city: str, country: str, coordinates: Optional[list] = None, *, with_pois: bool = True) -> dict:
    """Everything the model should know about one city, plus attribution entries.

    Missing sources are simply absent — a plan or summary is still generated
    when Overpass is throttled or a Wikivoyage article does not exist.
    """
    summary = wiki_summary(city)
    voyage = wikivoyage_sections(city)
    lat = lon = None
    if isinstance(coordinates, (list, tuple)) and len(coordinates) == 2:
        try:
            lat, lon = float(coordinates[0]), float(coordinates[1])
        except (TypeError, ValueError):
            lat = lon = None
    if lat is None and summary.get("lat") is not None:
        lat, lon = summary["lat"], summary["lon"]

    sources = []
    if summary.get("url"):
        sources.append(source_entry(f"Wikipedia — {summary.get('title') or city}", summary["url"], "CC BY-SA"))
    if voyage:
        sources.append(source_entry(
            f"Wikivoyage — {city}",
            f"https://en.wikivoyage.org/wiki/{urllib.parse.quote(city.replace(' ', '_'))}",
            "CC BY-SA",
        ))

    pois: list[dict] = []
    if with_pois and lat is not None and lon is not None:
        pois = nearby_pois(lat, lon)
        if pois:
            sources.append(source_entry("OpenStreetMap (Overpass)", "https://www.openstreetmap.org/copyright", "ODbL"))

    climate = climate_normals(lat, lon) if lat is not None and lon is not None else []
    if climate:
        sources.append(source_entry("Open-Meteo (archiwum klimatyczne)", "https://open-meteo.com/", "CC BY 4.0"))

    return {
        "city": city,
        "country": country,
        "coordinates": [lat, lon] if lat is not None and lon is not None else None,
        "wikipedia": summary,
        "wikivoyage": voyage,
        "pois": pois,
        "climateNormals": climate,
        "sources": sources,
    }
