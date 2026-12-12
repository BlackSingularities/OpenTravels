"""SQLite-backed data service replacing data_loader.py.

Returns the same dict structures as before — API endpoints are unchanged
except for swapping get_data_loader() → get_data_service(user_id).
"""
import json
import sqlite3
from typing import Any, Dict, List, Optional

from ..database import get_connection
from ..config import settings
from .image_service import ensure_thumbnail, rewrite_path, rewrite_paths, rewrite_model3d_path
from .media_security import sign_media_url
from .currency_service import currency_service
from .user_service import get_effective_user_id
from ..instance import main_currency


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
    # Both spellings occur in the wild; api/travels.py falls back to the camelCase
    # one, so it has to be signed too or the editor list thumbnails get a 403.
    if travel.get("coverThumbnail"):
        travel["coverThumbnail"] = rewrite_path(travel["coverThumbnail"])
    if travel.get("attachments"):
        travel["attachments"] = [sign_media_url(str(url)) for url in travel["attachments"]]
    for acc in travel.get("accommodation", []):
        acc["photos"] = rewrite_paths(acc.get("photos", []))
        if acc.get("attachments"):
            acc["attachments"] = [sign_media_url(str(url)) for url in acc["attachments"]]
    travel.pop("planViewPrevious", None)
    plan = travel.get("plan")
    if isinstance(plan, dict):
        for block in plan.get("blocks") or []:
            if isinstance(block, dict) and block.get("type") == "image":
                for img in block.get("images") or []:
                    if isinstance(img, dict) and img.get("url"):
                        img["url"] = sign_media_url(str(img["url"]))
    # travel["timeline"] is no longer live data — activities moved to the
    # "expenses" table (see DataService.expense_items). The blob key stays as
    # an unread migration-time backup, so it isn't rewritten here anymore.
    return travel


def _rewrite_photo(photo: dict) -> dict:
    # Editor photos store URL in "url" field; legacy photos use "imagePath"
    raw_image = photo.get("imagePath") or photo.get("url")
    raw_thumb = photo.get("thumbnailPath") or photo.get("url")
    photo["imagePath"] = rewrite_path(raw_image)
    photo["thumbnailPath"] = ensure_thumbnail(raw_image, raw_thumb)
    # Legacy rows stored a signed "url" at upload time; hand out a fresh one so
    # any consumer still reading that field doesn't hit an expired signature.
    if photo.get("url"):
        photo["url"] = photo["imagePath"]
    if photo.get("attachments"):
        photo["attachments"] = [sign_media_url(str(url)) for url in photo["attachments"]]
    if not photo.get("filename") and raw_image:
        photo["filename"] = raw_image.split("/")[-1]
    return photo


def _rewrite_expense_item(item: dict) -> dict:
    """Activities + purchases (unified "expenses" table, data.kind)."""
    raw_image = item.get("imagePath")
    item["imagePath"] = rewrite_path(raw_image)
    # Editor-uploaded purchases only ever set imagePath — derive the thumbnail so
    # list rows have something small to render instead of falling back to an emoji.
    item["thumbnailPath"] = ensure_thumbnail(raw_image, item.get("thumbnailPath")) if raw_image else rewrite_path(item.get("thumbnailPath"))
    item["model3dPath"] = rewrite_model3d_path(item.get("model3dPath"))
    if item.get("photos"):
        item["photos"] = rewrite_paths(item["photos"])
    if item.get("attachments"):
        item["attachments"] = [sign_media_url(str(url)) for url in item["attachments"]]
    return item


def _rewrite_transport_media(item: dict) -> dict:
    result = dict(item)
    for key in ("ticketUrls", "ticketFile", "attachments"):
        value = result.get(key)
        if isinstance(value, list):
            result[key] = [sign_media_url(str(url)) for url in value]
        elif isinstance(value, str):
            result[key] = sign_media_url(value)
    if isinstance(result.get("gpxUrl"), str):
        result["gpxUrl"] = sign_media_url(result["gpxUrl"])
    return result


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
    """User-scoped, read-only data access via SQLite.

    One instance is created per request (see get_data_service()). All methods
    here only ever SELECT, so a single lazily-opened connection is reused for
    every query on this instance instead of opening (and WAL-configuring) a
    fresh one per property access — writes go exclusively through
    editor_service.py on their own connections.
    """

    def __init__(self, user_id: int):
        self._uid = get_effective_user_id(user_id)
        self._travels_cache: Optional[List[dict]] = None
        self._conn: Optional[sqlite3.Connection] = None

    def _c(self) -> sqlite3.Connection:
        if self._conn is None:
            self._conn = get_connection()
        return self._conn

    # ── travels ──────────────────────────────────────────────────────────────

    @property
    def travels(self) -> List[dict]:
        if self._travels_cache is None:
            rows = self._c().execute(
                "SELECT data FROM travels WHERE user_id=?", (self._uid,)
            ).fetchall()
            travels = []
            for r in rows:
                d = _j(r["data"])
                if d.get("id"):  # skip metadata records
                    travels.append(_rewrite_travel(d))
            travels.sort(key=lambda t: t.get("startDate", ""), reverse=True)
            self._travels_cache = travels
        return self._travels_cache

    def get_travel_by_id(self, travel_id: str) -> Optional[dict]:
        return next((t for t in self.travels if t.get("id") == travel_id), None)

    # ── flights ──────────────────────────────────────────────────────────────

    @property
    def flights(self) -> List[dict]:
        rows = self._c().execute(
            "SELECT travel_id, data FROM flights WHERE user_id=?", (self._uid,)
        ).fetchall()
        return [_rewrite_transport_media(_j_with_travel_id(r)) for r in rows]

    def get_flights_by_travel_id(self, travel_id: str) -> List[dict]:
        rows = self._c().execute(
            "SELECT travel_id, data FROM flights WHERE user_id=? AND travel_id=?",
            (self._uid, travel_id)
        ).fetchall()
        return [_rewrite_transport_media(_j_with_travel_id(r)) for r in rows]

    # ── car trips ─────────────────────────────────────────────────────────────

    @property
    def car_trips(self) -> List[dict]:
        rows = self._c().execute(
            "SELECT travel_id, data FROM car_trips WHERE user_id=?", (self._uid,)
        ).fetchall()
        return [_rewrite_transport_media(_j_with_travel_id(r)) for r in rows]

    def get_car_trips_by_travel_id(self, travel_id: str) -> List[dict]:
        rows = self._c().execute(
            "SELECT travel_id, data FROM car_trips WHERE user_id=? AND travel_id=?",
            (self._uid, travel_id)
        ).fetchall()
        return [_rewrite_transport_media(_j_with_travel_id(r)) for r in rows]

    # ── other transports ─────────────────────────────────────────────────────

    @property
    def other_transports(self) -> List[dict]:
        rows = self._c().execute(
            "SELECT travel_id, data FROM other_transports WHERE user_id=?", (self._uid,)
        ).fetchall()
        return [_rewrite_transport_media(_j_with_travel_id(r)) for r in rows]

    def get_other_transports_by_travel_id(self, travel_id: str) -> List[dict]:
        rows = self._c().execute(
            "SELECT travel_id, data FROM other_transports WHERE user_id=? AND travel_id=?",
            (self._uid, travel_id)
        ).fetchall()
        return [_rewrite_transport_media(_j_with_travel_id(r)) for r in rows]

    # ── photos ────────────────────────────────────────────────────────────────

    @property
    def photos(self) -> List[dict]:
        rows = self._c().execute(
            "SELECT travel_id, data FROM photos WHERE user_id=?", (self._uid,)
        ).fetchall()
        return [_rewrite_photo(_j_with_travel_id(r)) for r in rows]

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

        # Fetch every photo row once (cheap JSON parse) and rewrite
        # (thumbnail generation + URL signing — the expensive part) only the
        # ones that actually belong to this travel, instead of running that
        # cost across the user's entire photo library on every travel view.
        rows = self._c().execute(
            "SELECT travel_id, data FROM photos WHERE user_id=?", (self._uid,)
        ).fetchall()
        matched = []
        for r in rows:
            p = _j(r["data"])
            if not p.get("id"):
                continue
            if p["id"] in photo_ids or r["travel_id"] == travel_id or p.get("travelId") == travel_id:
                matched.append(p)

        return [_rewrite_photo(p) for p in matched]

    # ── expenses (activities + purchases) ───────────────────────────────────────

    @property
    def expense_items(self) -> List[dict]:
        rows = self._c().execute(
            "SELECT travel_id, data FROM expenses WHERE user_id=?", (self._uid,)
        ).fetchall()
        return [_rewrite_expense_item(_j_with_travel_id(r)) for r in rows]

    def get_expense_items_by_travel_id(self, travel_id: str) -> List[dict]:
        rows = self._c().execute(
            "SELECT travel_id, data FROM expenses WHERE user_id=? AND travel_id=?",
            (self._uid, travel_id)
        ).fetchall()
        return [_rewrite_expense_item(_j_with_travel_id(r)) for r in rows]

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
        travel_names = {t["id"]: t["name"] for t in self.travels}
        for entry in self.expense_items:
            if entry.get("kind") != "activity":
                continue
            key = (entry.get("name", ""), entry.get("location", ""))
            if key not in seen:
                seen.add(key)
                places.append({**entry, "travelName": travel_names.get(entry.get("travelId"), "")})
        return places

    def get_linked_attraction_map(self) -> Dict[str, List[dict]]:
        """Reverse index: transport id -> activities linked to it with sharedCost=True.

        Used only to *display* the attraction's price on a transport that has no
        price of its own (because it's already counted on the activity) — never
        added to any cost total.
        """
        result: Dict[str, List[dict]] = {}
        for place in self.get_all_places():
            if not place.get("sharedCost"):
                continue
            linked = place.get("linkedTransports")
            if not isinstance(linked, list) or not linked:
                single_id = place.get("linkedTransportId")
                linked = [{"id": single_id}] if single_id else []
            for ref in linked:
                transport_id = ref.get("id") if isinstance(ref, dict) else None
                if not transport_id:
                    continue
                result.setdefault(transport_id, []).append({
                    "name": place.get("name"),
                    "price": place.get("price"),
                    "currency": place.get("currency") or main_currency(),
                })
        return result

    def attach_linked_attraction_info(self, items: List[dict]) -> List[dict]:
        """Adds informational-only linkedAttraction* fields to transport items
        that are linked from a sharedCost activity. Does not affect totals."""
        attraction_map = self.get_linked_attraction_map()
        if not attraction_map:
            return items
        for item in items:
            entries = attraction_map.get(item.get("id"))
            if not entries:
                continue
            total = 0.0
            for entry in entries:
                try:
                    total += float(entry.get("price") or 0)
                except (TypeError, ValueError):
                    pass
            currencies = {e.get("currency") for e in entries if e.get("currency")}
            item["linkedAttractionPrice"] = total
            item["linkedAttractionCurrency"] = next(iter(currencies)) if len(currencies) == 1 else main_currency()
            item["linkedAttractionName"] = ", ".join(e["name"] for e in entries if e.get("name"))
        return items


def get_data_service(user_id: int) -> DataService:
    return DataService(user_id)
