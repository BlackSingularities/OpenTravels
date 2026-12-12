"""Route finding via BRouter — turns waypoints into a route geometry + GPX.

Car uses road routing; train and metro follow railway tracks (BRouter's `rail`
profile handles mainline rail and subway). The engine URL is configurable
(`settings.brouter_url`) so it can point at the public instance or a self-hosted
BRouter for unlimited / long-distance routes.
"""
import json
from typing import Optional
from urllib import error, parse, request
from xml.sax.saxutils import escape

from ..config import settings


# Mode (as sent by the UI) → BRouter profile name.
MODE_PROFILES = {
    "car": "car-fast",
    "train": "rail",
    "metro": "rail",
    "bike": "trekking",
    "walk": "hiking-beta",
}

# GPX Studio profile names (web editor, chosen per segment) → route-finder modes above
STUDIO_PROFILES = {
    "driving": "car",
    "walking": "walk",
    "cycling": "bike",
    "rail": "train",
}


def _to_float(value) -> Optional[float]:
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _friendly_error(detail: str) -> str:
    d = (detail or "").lower()
    if "watchdog" in d or "killed" in d:
        return ("Publiczny silnik tras przerwał obliczenia (trasa za długa dla instancji publicznej). "
                "Skróć trasę albo skonfiguruj własny serwer BRouter (zmienna BROUTER_URL).")
    if "island" in d:
        return ("Punkt startowy lub docelowy jest zbyt daleko od przejezdnej trasy dla tego trybu "
                "(np. samochód poza drogą albo pociąg z dala od torów). Przesuń współrzędne bliżej "
                "drogi/torów albo dodaj punkt pośredni, klikając mapę.")
    if "not mapped" in d or "datafile" in d or "no data" in d:
        return ("Silnik tras nie ma danych dla tego obszaru. Pobierz segmenty tego regionu "
                "na serwerze BRouter (pliki .rd5).")
    return f"Silnik tras zwrócił błąd: {detail[:200]}"


def find_route(mode: str, points: list) -> dict:
    """points: list of [lat, lon]. Returns {geometry:[[lat,lon]...], distanceKm, durationMin}."""
    profile = MODE_PROFILES.get(mode)
    if not profile:
        raise ValueError(f"Nieobsługiwany tryb trasy: {mode}")
    cleaned = []
    for p in (points or []):
        try:
            cleaned.append((float(p[0]), float(p[1])))
        except (TypeError, ValueError, IndexError):
            continue
    if len(cleaned) < 2:
        raise ValueError("Potrzebne są co najmniej dwa poprawne punkty trasy.")

    # BRouter expects lon,lat pairs separated by "|"
    lonlats = "|".join(f"{lon},{lat}" for lat, lon in cleaned)
    query = parse.urlencode({
        "lonlats": lonlats,
        "profile": profile,
        "alternativeidx": 0,
        "format": "geojson",
    })
    url = f"{settings.brouter_url}?{query}"
    req = request.Request(url, headers={"User-Agent": "Travels2.0/1.0"})
    try:
        with request.urlopen(req, timeout=settings.brouter_timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(_friendly_error(detail)) from exc
    except Exception as exc:  # noqa: BLE001 — network/timeout/parse
        raise RuntimeError("Silnik tras jest niedostępny. Spróbuj ponownie później.") from exc

    return _parse_brouter(data)


def _parse_brouter(data: dict) -> dict:
    features = (data or {}).get("features") or []
    if not features:
        raise RuntimeError("Nie znaleziono trasy dla podanych punktów.")
    feature = features[0]
    coordinates = feature.get("geometry", {}).get("coordinates") or []
    # BRouter GeoJSON coords are [lon, lat, ele?]; the app uses [lat, lon].
    pts = [c for c in coordinates if isinstance(c, list) and len(c) >= 2]
    geometry = [[c[1], c[0]] for c in pts]
    if len(geometry) < 2:
        raise RuntimeError("Silnik zwrócił pustą trasę.")
    # BRouter adds terrain height as the 3rd coordinate — GPX Studio draws the elevation profile from it
    elevation = [(_to_float(c[2]) if len(c) >= 3 else None) for c in pts]
    props = feature.get("properties", {}) or {}
    dist_m = _to_float(props.get("track-length"))
    time_s = _to_float(props.get("total-time"))
    ascent = _to_float(props.get("filtered ascend"))
    return {
        "geometry": geometry,
        "elevation": elevation if any(e is not None for e in elevation) else None,
        "distanceKm": round(dist_m / 1000, 2) if dist_m else None,
        "durationMin": round(time_s / 60) if time_s else None,
        "ascentM": round(ascent) if ascent is not None else None,
    }


def build_gpx(geometry: list, name: str = "Trasa") -> bytes:
    """Build a minimal GPX track from a [[lat, lon(, ele)], ...] geometry."""
    def pt(p) -> str:
        ele = f"<ele>{float(p[2]):.1f}</ele>" if len(p) >= 3 and p[2] is not None else ""
        return f'      <trkpt lat="{float(p[0]):.6f}" lon="{float(p[1]):.6f}">{ele}</trkpt>'
    pts = "\n".join(pt(p) for p in geometry if p and p[0] is not None and p[1] is not None)
    gpx = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<gpx version="1.1" creator="Travels 2.0" xmlns="http://www.topografix.com/GPX/1/1">\n'
        f'  <trk><name>{escape(name)}</name><trkseg>\n{pts}\n  </trkseg></trk>\n'
        '</gpx>\n'
    )
    return gpx.encode("utf-8")
