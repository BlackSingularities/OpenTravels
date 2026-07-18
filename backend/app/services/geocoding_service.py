import json
import time
import urllib.request
import urllib.parse
from pathlib import Path
from threading import Lock

_CACHE_FILE = Path(__file__).parent.parent.parent / "data" / "geocode_cache.json"
_NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
_NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse"
_USER_AGENT = "Travels2.0/1.0"
_RATE_LIMIT = 1.1  # seconds between requests


class GeocodingService:
    def __init__(self):
        self._cache: dict[str, list | None] = {}
        self._lock = Lock()
        self._last_request = 0.0
        self._load_cache()

    def _load_cache(self):
        if _CACHE_FILE.exists():
            try:
                self._cache = json.loads(_CACHE_FILE.read_text(encoding="utf-8"))
            except Exception:
                self._cache = {}

    def _save_cache(self):
        try:
            _CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
            _CACHE_FILE.write_text(json.dumps(self._cache, ensure_ascii=False, indent=2), encoding="utf-8")
        except Exception:
            pass

    def _nominatim(self, address: str) -> list | None:
        with self._lock:
            elapsed = time.monotonic() - self._last_request
            if elapsed < _RATE_LIMIT:
                time.sleep(_RATE_LIMIT - elapsed)
            params = urllib.parse.urlencode({"q": address, "format": "json", "limit": 1})
            req = urllib.request.Request(
                f"{_NOMINATIM_URL}?{params}",
                headers={"User-Agent": _USER_AGENT},
            )
            try:
                with urllib.request.urlopen(req, timeout=5) as resp:
                    data = json.loads(resp.read().decode())
            except Exception:
                data = []
            finally:
                self._last_request = time.monotonic()
        if data:
            return [float(data[0]["lat"]), float(data[0]["lon"])]
        return None

    def _fallback_queries(self, address: str) -> list[str]:
        """Generate progressively simpler queries for difficult addresses."""
        import re
        queries = []
        parts = [p.strip() for p in address.split(",")]

        # Find the part that starts with a postal code followed by a city name: "30121 Venezia VE"
        for i, part in enumerate(parts):
            if re.match(r'^\d{4,6}\s+\D', part.strip()):
                queries.append(part.strip())
                if i + 1 < len(parts) and not re.match(r'^\d{4,6}\b', parts[i + 1].strip()):
                    queries.insert(0, f"{part.strip()}, {parts[i+1].strip()}")
                break

        # Middle segments (skip first street part and last country part if >2 parts)
        if len(parts) > 2:
            queries.append(", ".join(parts[1:-1]))

        return queries

    def geocode(self, address: str) -> list | None:
        key = address.strip().lower()
        if key in self._cache:
            return self._cache[key]
        result = self._nominatim(address)
        if result is None:
            for fallback in self._fallback_queries(address):
                fkey = fallback.strip().lower()
                if fkey == key:
                    continue
                if fkey in self._cache:
                    result = self._cache[fkey]
                else:
                    result = self._nominatim(fallback)
                    self._cache[fkey] = result
                if result:
                    break
        self._cache[key] = result
        self._save_cache()
        return result

    # ── proxy for the frontend LocationPicker (keeps Nominatim usage server-side:
    #    one User-Agent, shared rate limit, on-disk cache) ──────────────────────

    def _rate_limited_json(self, url: str):
        with self._lock:
            elapsed = time.monotonic() - self._last_request
            if elapsed < _RATE_LIMIT:
                time.sleep(_RATE_LIMIT - elapsed)
            req = urllib.request.Request(
                url, headers={"User-Agent": _USER_AGENT, "Accept-Language": "pl,en"}
            )
            try:
                with urllib.request.urlopen(req, timeout=5) as resp:
                    return json.loads(resp.read().decode())
            except Exception:
                return None
            finally:
                self._last_request = time.monotonic()

    def search(self, query: str, limit: int = 5) -> list[dict]:
        """Forward search → list of {lat, lon, display_name}. Cached."""
        query = (query or "").strip()
        if not query:
            return []
        limit = max(1, min(int(limit or 5), 10))
        key = f"s:{limit}:{query.lower()}"
        if key in self._cache:
            return self._cache[key] or []
        params = urllib.parse.urlencode({"q": query, "format": "json", "limit": limit})
        data = self._rate_limited_json(f"{_NOMINATIM_URL}?{params}")
        results: list[dict] = []
        if isinstance(data, list):
            for r in data:
                try:
                    results.append({
                        "lat": float(r["lat"]),
                        "lon": float(r["lon"]),
                        "display_name": r.get("display_name", ""),
                    })
                except (KeyError, ValueError, TypeError):
                    continue
        self._cache[key] = results
        self._save_cache()
        return results

    def reverse(self, lat: float, lon: float) -> str | None:
        """Reverse geocode → display_name string. Cached."""
        try:
            lat_f, lon_f = float(lat), float(lon)
        except (TypeError, ValueError):
            return None
        key = f"r:{lat_f:.5f},{lon_f:.5f}"
        if key in self._cache:
            return self._cache[key]
        params = urllib.parse.urlencode({"lat": lat_f, "lon": lon_f, "format": "json"})
        data = self._rate_limited_json(f"{_NOMINATIM_REVERSE_URL}?{params}")
        name = data.get("display_name") if isinstance(data, dict) else None
        self._cache[key] = name
        self._save_cache()
        return name


geocoding_service = GeocodingService()
