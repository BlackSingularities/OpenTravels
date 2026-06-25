"""SQLite-backed data service replacing data_loader.py.

Returns the same dict structures as before — API endpoints are unchanged
except for swapping get_data_loader() → get_data_service(user_id).
"""
import json
from typing import Any, Dict, List, Optional

from ..database import db
from ..config import settings
from .image_service import ensure_thumbnail, rewrite_path, rewrite_paths, rewrite_model3d_path
from .currency_service import currency_service
from .user_service import get_effective_user_id


# ── helpers ──────────────────────────────────────────────────────────────────

def _j(row_data: str) -> dict:
    try:
        return json.loads(row_data)
    except Exception:
        return {}


def _j_with_travel_id(row) -> dict:
    """Parse JSON data and inject travel_id from column if missing in JSON blob."""
    d = _j(row["data"])
    if not d.get("travelId") and row["travel_id"]:
        d["travelId"] = row["travel_id"]
    return d


def _rewrite_travel(travel: dict) -> dict:
    travel["coverImage"] = rewrite_path(travel.get("coverImage"))
    travel["cover-thumbnail"] = rewrite_path(travel.get("cover-thumbnail"))
    for acc in travel.get("accommodation", []):
        acc["photos"] = rewrite_paths(acc.get("photos", []))
    for entry in travel.get("timeline", []):
        entry["photos"] = rewrite_paths(entry.get("photos", []))
    return travel


def _rewrite_photo(photo: dict) -> dict:
    # Editor photos store URL in "url" field; legacy photos use "imagePath"
    raw_image = photo.get("imagePath") or photo.get("url")
    raw_thumb = photo.get("thumbnailPath") or photo.get("url")
    photo["imagePath"] = rewrite_path(raw_image)
    photo["thumbnailPath"] = ensure_thumbnail(raw_image, raw_thumb)
    if not photo.get("filename") and raw_image:
        photo["filename"] = raw_image.split("/")[-1]
    return photo


def _rewrite_souvenir(souvenir: dict) -> dict:
    souvenir["imagePath"] = rewrite_path(souvenir.get("imagePath"))
    souvenir["thumbnailPath"] = rewrite_path(souvenir.get("thumbnailPath"))
    souvenir["model3dPath"] = rewrite_model3d_path(souvenir.get("model3dPath"))
    return souvenir


# ── reference data (shared, not user-specific) ──────────────────────────────

def _read_json(path) -> Optional[Any]:
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


def load_exchange_rates() -> None:
    rates_data = _read_json(settings.data_path / "data" / "exchange-rates.json")
    if rates_data:
        currency_service.load(rates_data.get("rates", []))


def get_airports() -> Dict[str, Any]:
    data = _read_json(settings.data_path / "data" / "airports.json")
    if data:
        return data.get("airports", data)
    return {}


# ── DataService ──────────────────────────────────────────────────────────────

class DataService:
    """User-scoped data access via SQLite."""

    def __init__(self, user_id: int):
        self._uid = get_effective_user_id(user_id)
        self._travels_cache: Optional[List[dict]] = None

    # ── travels ──────────────────────────────────────────────────────────────

    @property
    def travels(self) -> List[dict]:
        if self._travels_cache is None:
            with db() as conn:
                rows = conn.execute(
                    "SELECT data FROM travels WHERE user_id=?", (self._uid,)
                ).fetchall()
            travels = []
            for r in rows:
                d = _j(r["data"])
                if d.get("id"):  # skip metadata records (e.g. demo-seed-version)
                    travels.append(_rewrite_travel(d))
            travels.sort(key=lambda t: t.get("startDate", ""), reverse=True)
            self._travels_cache = travels
        return self._travels_cache

    def get_travel_by_id(self, travel_id: str) -> Optional[dict]:
        return next((t for t in self.travels if t.get("id") == travel_id), None)

    # ── flights ──────────────────────────────────────────────────────────────

    @property
    def flights(self) -> List[dict]:
        with db() as conn:
            rows = conn.execute(
                "SELECT travel_id, data FROM flights WHERE user_id=?", (self._uid,)
            ).fetchall()
        return [_j_with_travel_id(r) for r in rows]

    def get_flights_by_travel_id(self, travel_id: str) -> List[dict]:
        with db() as conn:
            rows = conn.execute(
                "SELECT travel_id, data FROM flights WHERE user_id=? AND travel_id=?",
                (self._uid, travel_id)
            ).fetchall()
        return [_j_with_travel_id(r) for r in rows]

    # ── car trips ─────────────────────────────────────────────────────────────

    @property
    def car_trips(self) -> List[dict]:
        with db() as conn:
            rows = conn.execute(
                "SELECT travel_id, data FROM car_trips WHERE user_id=?", (self._uid,)
            ).fetchall()
        return [_j_with_travel_id(r) for r in rows]

    def get_car_trips_by_travel_id(self, travel_id: str) -> List[dict]:
        with db() as conn:
            rows = conn.execute(
                "SELECT travel_id, data FROM car_trips WHERE user_id=? AND travel_id=?",
                (self._uid, travel_id)
            ).fetchall()
        return [_j_with_travel_id(r) for r in rows]

    # ── other transports ─────────────────────────────────────────────────────

    @property
    def other_transports(self) -> List[dict]:
        with db() as conn:
            rows = conn.execute(
                "SELECT travel_id, data FROM other_transports WHERE user_id=?", (self._uid,)
            ).fetchall()
        return [_j_with_travel_id(r) for r in rows]

    def get_other_transports_by_travel_id(self, travel_id: str) -> List[dict]:
        with db() as conn:
            rows = conn.execute(
                "SELECT travel_id, data FROM other_transports WHERE user_id=? AND travel_id=?",
                (self._uid, travel_id)
            ).fetchall()
        return [_j_with_travel_id(r) for r in rows]

    # ── photos ────────────────────────────────────────────────────────────────

    @property
    def photos(self) -> List[dict]:
        with db() as conn:
            rows = conn.execute(
                "SELECT data FROM photos WHERE user_id=?", (self._uid,)
            ).fetchall()
        return [_rewrite_photo(_j(r["data"])) for r in rows]

    def get_photos_by_travel_id(self, travel_id: str) -> List[dict]:
        travel = self.get_travel_by_id(travel_id)
        photo_ids: set = set()

        def collect_ids(obj):
            if isinstance(obj, list):
                for item in obj:
                    if isinstance(item, str) and item.startswith("photo"):
                        photo_ids.add(item)
                    elif isinstance(item, dict):
                        collect_ids(item)
            elif isinstance(obj, dict):
                for v in obj.values():
                    collect_ids(v)

        if travel:
            collect_ids(travel)

        with db() as conn:
            rows = conn.execute(
                "SELECT data FROM photos WHERE user_id=? AND travel_id=?",
                (self._uid, travel_id)
            ).fetchall()
        direct = {_j(r["data"])["id"] for r in rows}

        return [
            _rewrite_photo(p) for p in self.photos
            if p.get("id") in photo_ids or p.get("id") in direct or p.get("travelId") == travel_id
        ]

    # ── souvenirs ─────────────────────────────────────────────────────────────

    @property
    def souvenirs(self) -> List[dict]:
        with db() as conn:
            rows = conn.execute(
                "SELECT data FROM souvenirs WHERE user_id=?", (self._uid,)
            ).fetchall()
        return [_rewrite_souvenir(_j(r["data"])) for r in rows]

    def get_souvenirs_by_travel_id(self, travel_id: str) -> List[dict]:
        with db() as conn:
            rows = conn.execute(
                "SELECT data FROM souvenirs WHERE user_id=? AND travel_id=?",
                (self._uid, travel_id)
            ).fetchall()
        return [_rewrite_souvenir(_j(r["data"])) for r in rows]

    # ── derived ───────────────────────────────────────────────────────────────

    def get_accommodations(self) -> List[dict]:
        result = []
        for travel in self.travels:
            for acc in travel.get("accommodation", []):
                result.append({
                    **acc,
                    "travelId": travel["id"],
                    "travelName": travel["name"],
                    "travelCountries": travel.get("countries", []),
                })
        return result

    def get_all_places(self) -> List[dict]:
        seen: set = set()
        places = []
        for travel in self.travels:
            for entry in travel.get("timeline", []):
                if entry.get("type") == "activity":
                    key = (entry.get("name", ""), entry.get("location", ""))
                    if key not in seen:
                        seen.add(key)
                        places.append({**entry, "travelId": travel["id"], "travelName": travel["name"]})
        return places


def get_data_service(user_id: int) -> DataService:
    return DataService(user_id)
