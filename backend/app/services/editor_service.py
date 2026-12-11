import io
import json
import math
import shutil
import uuid
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Optional

from ..config import settings
from ..database import db
from .derived_fields import compute_accommodation, compute_derived
from .media_security import sign_media_url, strip_media_signature, strip_media_signatures_deep

try:
    import pillow_heif
    pillow_heif.register_heif_opener()
except ImportError:
    pass

# Formats stored as JPEG: HEIC/HEIF (iPhone) render only in Safari, and AVIF —
# common in images saved from the web — trips up older browsers, the thumbnail
# pipeline and every external tool the photo might end up in.
_CONVERT_TO_JPEG_EXTS = {".heic", ".heif", ".avif"}
# ISO-BMFF brands at bytes 8..12 of an HEIF-family file — catches files whose
# name lies (an AVIF saved as "photo.jpg" is common with web downloads).
_CONVERT_TO_JPEG_BRANDS = {b"avif", b"avis", b"heic", b"heix", b"heim", b"heis", b"hevc", b"hevx", b"mif1", b"msf1"}
_MAX_ORIGINAL_SIZE = 1 * 1024 * 1024  # 1 MB
_MAX_ORIGINAL_DIMENSION = 3000  # longest side, px


def generate_id() -> str:
    return uuid.uuid4().hex[:12]


def _strip_non_finite_deep(value):
    """Replace NaN/Infinity floats with None, recursively.

    A NaN can slip in from bad EXIF GPS data (``Number("NaN").toFixed(6)`` used
    to produce the literal string "NaN" client-side) or similar float parsing.
    ``json.dumps``/``json.loads`` round-trip NaN fine, but Starlette's
    JSONResponse uses ``allow_nan=False`` — one such value in a record makes
    every future read of that row 500, permanently, until the data is fixed.
    """
    if isinstance(value, float) and not math.isfinite(value):
        return None
    if isinstance(value, dict):
        return {k: _strip_non_finite_deep(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_strip_non_finite_deep(v) for v in value]
    return value


def _sanitize(data: dict) -> dict:
    """Strip short-lived media signatures and non-JSON-compliant floats before
    anything is persisted.

    Read endpoints hand out ``/api/images/...?expires=…&sig=…`` and several edit
    forms spread the whole GET response back into their save payload. Storing
    those signatures makes the media middleware answer 403 an hour later, so the
    canonical (unsigned) path is what goes into the JSON blob — every read signs
    it again on the way out.
    """
    return _strip_non_finite_deep(strip_media_signatures_deep(data))


def _strip_client_currency_fields(data: dict) -> dict:
    """Server-derived PLN values and exchange quotes are never client-owned."""
    data.pop("pricePln", None)
    data.pop("currencyConversion", None)
    data.pop("currencyConversions", None)
    return data


# ---------------------------------------------------------------------------
# Travels
# ---------------------------------------------------------------------------

def create_travel(user_id: int, data: dict) -> str:
    new_id = generate_id()
    data = _sanitize(data)
    data["id"] = new_id
    with db() as conn:
        conn.execute(
            "INSERT INTO travels (id, user_id, data) VALUES (?, ?, ?)",
            (new_id, user_id, json.dumps(data)),
        )
    return new_id


def update_travel(user_id: int, item_id: str, data: dict) -> bool:
    data = _sanitize(data)
    data["id"] = item_id
    with db() as conn:
        # Preserve embedded arrays managed by dedicated endpoints —
        # update_travel only handles top-level travel metadata.
        existing_row = conn.execute(
            "SELECT data FROM travels WHERE id = ? AND user_id = ?",
            (item_id, user_id),
        ).fetchone()
        if existing_row:
            existing = json.loads(existing_row[0])
            for key in ("accommodation", "timeline", "visitedCities", "odwiedzone_miasta", "coverImage", "coverThumbnail", "summary", "plan", "planView", "planViewPrevious"):
                if key in existing and (key not in data or key in ("plan", "planView", "planViewPrevious")):
                    data[key] = existing[key]
        cur = conn.execute(
            "UPDATE travels SET data = ? WHERE id = ? AND user_id = ?",
            (json.dumps(data), item_id, user_id),
        )
    return cur.rowcount > 0


def save_travel_plan(user_id: int, travel_id: str, plan: dict) -> bool:
    """Replace only planning data; never create actual expenses or timeline events."""
    with db() as conn:
        row = conn.execute("SELECT data FROM travels WHERE id = ? AND user_id = ?", (travel_id, user_id)).fetchone()
        if not row:
            return False
        travel = json.loads(row[0])
        previous = travel.get("plan") if isinstance(travel.get("plan"), dict) else {}
        if "sheets" not in plan and previous.get("sheets"):
            plan = {**plan, "sheets": previous["sheets"]}
        travel["plan"] = _sanitize(plan)
        conn.execute("UPDATE travels SET data = ? WHERE id = ? AND user_id = ?", (json.dumps(travel), travel_id, user_id))
    return True


def delete_travel(user_id: int, item_id: str) -> bool:
    with db() as conn:
        # Cascade delete related records
        for table in ("flights", "car_trips", "other_transports", "souvenirs", "expenses", "photos"):
            conn.execute(
                f"DELETE FROM {table} WHERE travel_id = ? AND user_id = ?",
                (item_id, user_id),
            )
        cur = conn.execute(
            "DELETE FROM travels WHERE id = ? AND user_id = ?",
            (item_id, user_id),
        )
    return cur.rowcount > 0


# ---------------------------------------------------------------------------
# Flights
# ---------------------------------------------------------------------------

def create_flight(user_id: int, travel_id: str, data: dict) -> str:
    new_id = generate_id()
    data = _strip_client_currency_fields(_sanitize(data))
    data["id"] = new_id
    compute_derived("flights", data)
    with db() as conn:
        conn.execute(
            "INSERT INTO flights (id, user_id, travel_id, data) VALUES (?, ?, ?, ?)",
            (new_id, user_id, travel_id, json.dumps(data)),
        )
    return new_id


def update_flight(user_id: int, item_id: str, data: dict) -> bool:
    return _update_flat_record("flights", user_id, item_id, data)


def delete_flight(user_id: int, item_id: str) -> bool:
    with db() as conn:
        cur = conn.execute(
            "DELETE FROM flights WHERE id = ? AND user_id = ?",
            (item_id, user_id),
        )
    return cur.rowcount > 0


# ---------------------------------------------------------------------------
# Car trips
# ---------------------------------------------------------------------------

def create_car_trip(user_id: int, travel_id: str, data: dict) -> str:
    new_id = generate_id()
    data = _strip_client_currency_fields(_sanitize(data))
    data["id"] = new_id
    compute_derived("car_trips", data)
    with db() as conn:
        conn.execute(
            "INSERT INTO car_trips (id, user_id, travel_id, data) VALUES (?, ?, ?, ?)",
            (new_id, user_id, travel_id, json.dumps(data)),
        )
    return new_id


def update_car_trip(user_id: int, item_id: str, data: dict) -> bool:
    return _update_flat_record("car_trips", user_id, item_id, data)


def delete_car_trip(user_id: int, item_id: str) -> bool:
    with db() as conn:
        cur = conn.execute(
            "DELETE FROM car_trips WHERE id = ? AND user_id = ?",
            (item_id, user_id),
        )
    return cur.rowcount > 0


# ---------------------------------------------------------------------------
# Other transports
# ---------------------------------------------------------------------------

def create_other_transport(user_id: int, travel_id: str, data: dict) -> str:
    new_id = generate_id()
    data = _strip_client_currency_fields(_sanitize(data))
    data["id"] = new_id
    compute_derived("other_transports", data)
    with db() as conn:
        conn.execute(
            "INSERT INTO other_transports (id, user_id, travel_id, data) VALUES (?, ?, ?, ?)",
            (new_id, user_id, travel_id, json.dumps(data)),
        )
    return new_id


def _merge_preserve(existing: dict, incoming: dict) -> dict:
    """Merge form/API data over an existing record without losing untouched fields.

    Keys absent from ``incoming`` keep their existing values — this is what stops
    edit forms that don't round-trip every field (flight callsign/registration,
    souvenir image/3D model, accommodation attachments, technical fields like
    gpxUrl/csvFile/timezone/duration/distance) from silently wiping stored data on
    the next save. Keys present in ``incoming`` win, even when empty, so a user can
    still deliberately clear a field. Nested objects (e.g. flight from/to) merge
    recursively so a partial endpoint update never drops sibling keys.
    """
    result = dict(existing)
    for key, value in incoming.items():
        if isinstance(result.get(key), dict) and isinstance(value, dict):
            result[key] = _merge_preserve(result[key], value)
        else:
            result[key] = value
    return result


def _update_flat_record(table: str, user_id: int, item_id: str, data: dict) -> bool:
    """Merge-preserve update for a flat-table entity (flights/car_trips/etc.)."""
    with db() as conn:
        row = conn.execute(f"SELECT data FROM {table} WHERE id=? AND user_id=?", (item_id, user_id)).fetchone()
        if not row:
            return False
        merged = _merge_preserve(json.loads(row[0]), _strip_client_currency_fields(_sanitize(data)))
        merged["id"] = item_id
        compute_derived(table, merged)
        cur = conn.execute(
            f"UPDATE {table} SET data = ? WHERE id = ? AND user_id = ?",
            (json.dumps(merged), item_id, user_id),
        )
    return cur.rowcount > 0


def update_other_transport(user_id: int, item_id: str, data: dict) -> bool:
    return _update_flat_record("other_transports", user_id, item_id, data)


def delete_other_transport(user_id: int, item_id: str) -> bool:
    with db() as conn:
        cur = conn.execute(
            "DELETE FROM other_transports WHERE id = ? AND user_id = ?",
            (item_id, user_id),
        )
    return cur.rowcount > 0


# ---------------------------------------------------------------------------
# 3D models (purchases — expenses.kind == "purchase")
# ---------------------------------------------------------------------------

ALLOWED_MODEL_EXTS = {".glb", ".gltf", ".obj", ".stl", ".fbx"}


def upload_model3d(user_id: int, expense_id: str, file_bytes: bytes, filename: str) -> Optional[str]:
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_MODEL_EXTS:
        return None

    model_dir = settings.data_path / "assets" / "models3d" / "uploads" / str(user_id)
    model_dir.mkdir(parents=True, exist_ok=True)

    safe_name = f"{expense_id}_{uuid.uuid4().hex[:6]}{ext}"
    dest = model_dir / safe_name
    dest.write_bytes(file_bytes)

    url = f"/api/models3d/uploads/{user_id}/{safe_name}"

    with db() as conn:
        row = conn.execute("SELECT data FROM expenses WHERE id=? AND user_id=?", (expense_id, user_id)).fetchone()
        if not row:
            dest.unlink(missing_ok=True)
            return None
        data = json.loads(row[0])
        old_path = data.get("model3dPath")
        if old_path:
            _delete_model3d_file(old_path)
        data["model3dPath"] = url
        conn.execute("UPDATE expenses SET data=? WHERE id=? AND user_id=?", (json.dumps(data), expense_id, user_id))

    # Stored value stays the canonical path; only the URL handed back to the
    # caller (for an immediate in-editor preview) is signed — media routes
    # reject unsigned requests, and the GET-read path signs fresh on every read.
    return sign_media_url(url)


def delete_model3d(user_id: int, expense_id: str) -> bool:
    with db() as conn:
        row = conn.execute("SELECT data FROM expenses WHERE id=? AND user_id=?", (expense_id, user_id)).fetchone()
        if not row:
            return False
        data = json.loads(row[0])
        old_path = data.pop("model3dPath", None)
        if old_path:
            _delete_model3d_file(old_path)
        conn.execute("UPDATE expenses SET data=? WHERE id=? AND user_id=?", (json.dumps(data), expense_id, user_id))
    return True


def _delete_model3d_file(url: str) -> None:
    try:
        rel = (strip_media_signature(url) or "").removeprefix("/api/models3d/")
        path = settings.data_path / "assets" / "models3d" / rel
        base = settings.data_path / "assets" / "models3d"
        if path.exists() and path.is_relative_to(base):
            path.unlink()
    except Exception:
        pass


# ---------------------------------------------------------------------------
# Bulk reassign (move items between travels)
# ---------------------------------------------------------------------------

def reassign_flat(user_id: int, table: str, ids: list[str], new_travel_id: str) -> int:
    """Change travel_id for flat-table entities (flights, car_trips, other_transports, souvenirs, photos)."""
    if not ids:
        return 0
    placeholders = ",".join("?" * len(ids))
    with db() as conn:
        rows = conn.execute(
            f"SELECT id, data FROM {table} WHERE id IN ({placeholders}) AND user_id=?",
            [*ids, user_id],
        ).fetchall()
        count = 0
        for row in rows:
            d = json.loads(row["data"])
            d["travelId"] = new_travel_id
            conn.execute(
                f"UPDATE {table} SET travel_id=?, data=? WHERE id=? AND user_id=?",
                (new_travel_id, json.dumps(d), row["id"], user_id),
            )
            count += 1
    return count


def reassign_accommodation(user_id: int, from_travel_id: str, acc_id: str, to_travel_id: str) -> bool:
    """Move an accommodation from one travel's JSON to another."""
    with db() as conn:
        src_row = conn.execute("SELECT data FROM travels WHERE id=? AND user_id=?", (from_travel_id, user_id)).fetchone()
        dst_row = conn.execute("SELECT data FROM travels WHERE id=? AND user_id=?", (to_travel_id, user_id)).fetchone()
    if not src_row or not dst_row:
        return False
    src = json.loads(src_row[0])
    dst = json.loads(dst_row[0])
    accs = src.get("accommodation", [])
    target = next((a for a in accs if a.get("id") == acc_id), None)
    if not target:
        return False
    src["accommodation"] = [a for a in accs if a.get("id") != acc_id]
    dst.setdefault("accommodation", []).append(target)
    with db() as conn:
        conn.execute("UPDATE travels SET data=? WHERE id=? AND user_id=?", (json.dumps(src), from_travel_id, user_id))
        conn.execute("UPDATE travels SET data=? WHERE id=? AND user_id=?", (json.dumps(dst), to_travel_id, user_id))
    return True


def bulk_delete_flat(user_id: int, table: str, ids: list[str]) -> int:
    if not ids:
        return 0
    placeholders = ",".join("?" * len(ids))
    with db() as conn:
        cur = conn.execute(
            f"DELETE FROM {table} WHERE id IN ({placeholders}) AND user_id=?",
            [*ids, user_id],
        )
    return cur.rowcount


def bulk_set_photo_coordinates(user_id: int, ids: list[str], coordinates: Optional[list[float]]) -> int:
    """Set (or, when coordinates is None, clear) the coordinates field on many photos at once."""
    return sum(1 for pid in ids if update_photo(user_id, pid, {"coordinates": coordinates}))


def bulk_delete_accommodations(user_id: int, items: list[dict]) -> int:
    """items: [{travel_id, acc_id}]"""
    count = 0
    travel_updates: dict[str, str] = {}
    with db() as conn:
        by_travel: dict[str, list[str]] = {}
        for item in items:
            tid, aid = item["travel_id"], item["acc_id"]
            by_travel.setdefault(tid, []).append(aid)
        for tid, acc_ids in by_travel.items():
            row = conn.execute("SELECT data FROM travels WHERE id=? AND user_id=?", (tid, user_id)).fetchone()
            if not row:
                continue
            travel = json.loads(row[0])
            before = len(travel.get("accommodation", []))
            travel["accommodation"] = [a for a in travel.get("accommodation", []) if a.get("id") not in acc_ids]
            count += before - len(travel["accommodation"])
            travel_updates[tid] = json.dumps(travel)
        for tid, data_str in travel_updates.items():
            conn.execute("UPDATE travels SET data=? WHERE id=? AND user_id=?", (data_str, tid, user_id))
    return count


# ---------------------------------------------------------------------------
# GPX files
# ---------------------------------------------------------------------------

_TABLE_MAP = {
    "flight": "flights",
    "car_trip": "car_trips",
    "other_transport": "other_transports",
}


def _haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Distance in meters between two lat/lon points."""
    R = 6_371_000
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlam = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2) ** 2
    return 2 * R * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def parse_gpx(file_bytes: bytes) -> dict:
    """Return basic stats parsed from a GPX file."""
    NS = {"gpx": "http://www.topografix.com/GPX/1/1"}
    try:
        root = ET.fromstring(file_bytes)
        # Support both namespaced and plain GPX
        ns = "gpx" if root.tag.startswith("{") else None
        tag = lambda t: f"gpx:{t}" if ns else t

        trkpts = root.findall(f".//{tag('trkpt')}", NS if ns else {})
        if not trkpts:
            return {}

        lats, lons, eles, times = [], [], [], []
        for pt in trkpts:
            try:
                lats.append(float(pt.attrib["lat"]))
                lons.append(float(pt.attrib["lon"]))
            except (KeyError, ValueError):
                continue
            ele_el = pt.find(tag("ele"), NS if ns else {})
            if ele_el is not None and ele_el.text:
                try:
                    eles.append(float(ele_el.text))
                except ValueError:
                    pass
            time_el = pt.find(tag("time"), NS if ns else {})
            if time_el is not None and time_el.text:
                times.append(time_el.text.strip())

        if not lats:
            return {}

        # Distance
        distance_m = sum(
            _haversine(lats[i], lons[i], lats[i + 1], lons[i + 1])
            for i in range(len(lats) - 1)
        )

        # Elevation gain/loss
        ele_gain = ele_loss = 0.0
        for i in range(len(eles) - 1):
            d = eles[i + 1] - eles[i]
            if d > 0:
                ele_gain += d
            else:
                ele_loss += abs(d)

        # Duration from timestamps
        duration_min = None
        if len(times) >= 2:
            from datetime import datetime, timezone
            fmt_variants = ["%Y-%m-%dT%H:%M:%SZ", "%Y-%m-%dT%H:%M:%S.%fZ", "%Y-%m-%dT%H:%M:%S%z"]
            def parse_time(s: str):
                for fmt in fmt_variants:
                    try:
                        return datetime.strptime(s, fmt)
                    except ValueError:
                        pass
                return None
            t0, t1 = parse_time(times[0]), parse_time(times[-1])
            if t0 and t1:
                duration_min = round(abs((t1 - t0).total_seconds()) / 60)

        # Bounding box
        bbox = [min(lats), min(lons), max(lats), max(lons)]

        result: dict = {
            "pointCount": len(lats),
            "distanceKm": round(distance_m / 1000, 2),
            "bbox": bbox,
            "startCoord": [lats[0], lons[0]],
            "endCoord": [lats[-1], lons[-1]],
        }
        if duration_min is not None:
            result["durationMin"] = duration_min
        if eles:
            result["elevationGainM"] = round(ele_gain)
            result["elevationLossM"] = round(ele_loss)
            result["elevationMaxM"] = round(max(eles))
            result["elevationMinM"] = round(min(eles))

        return result
    except Exception:
        return {}


def upload_gpx(user_id: int, transport_type: str, item_id: str, file_bytes: bytes, filename: str) -> Optional[dict]:
    table = _TABLE_MAP.get(transport_type)
    if not table:
        return None

    gpx_dir = settings.data_path / "assets" / "gpx" / "uploads" / str(user_id)
    gpx_dir.mkdir(parents=True, exist_ok=True)

    safe_name = f"{item_id}_{uuid.uuid4().hex[:6]}.gpx"
    dest = gpx_dir / safe_name
    dest.write_bytes(file_bytes)

    url = f"/api/gpx/uploads/{user_id}/{safe_name}"
    stats = parse_gpx(file_bytes)

    with db() as conn:
        row = conn.execute(f"SELECT data FROM {table} WHERE id=? AND user_id=?", (item_id, user_id)).fetchone()
        if not row:
            dest.unlink(missing_ok=True)
            return None
        data = json.loads(row[0])
        old_url = data.get("gpxUrl")
        if old_url:
            _delete_gpx_file(old_url)
        data["gpxUrl"] = url
        if stats:
            data["gpxStats"] = stats
        compute_derived(table, data)  # GPX absolute rule: distance + endpoints from track
        conn.execute(f"UPDATE {table} SET data=? WHERE id=? AND user_id=?", (json.dumps(data), item_id, user_id))

    # Stored gpxUrl stays canonical; the response is signed so the map preview
    # inside the still-open edit modal can load it before the entity is saved.
    return {"url": sign_media_url(url), "stats": stats}


def delete_gpx(user_id: int, transport_type: str, item_id: str) -> bool:
    table = _TABLE_MAP.get(transport_type)
    if not table:
        return False
    with db() as conn:
        row = conn.execute(f"SELECT data FROM {table} WHERE id=? AND user_id=?", (item_id, user_id)).fetchone()
        if not row:
            return False
        data = json.loads(row[0])
        old_url = data.pop("gpxUrl", None)
        if old_url:
            _delete_gpx_file(old_url)
        conn.execute(f"UPDATE {table} SET data=? WHERE id=? AND user_id=?", (json.dumps(data), item_id, user_id))
    return True


def _delete_gpx_file(url: str) -> None:
    try:
        rel = (strip_media_signature(url) or "").removeprefix("/api/gpx/")
        path = settings.data_path / "assets" / "gpx" / rel
        if path.exists() and path.is_relative_to(settings.data_path / "assets" / "gpx"):
            path.unlink()
    except Exception:
        pass


# ---------------------------------------------------------------------------
# Expenses (activities + purchases — data.kind: "activity" | "purchase")
# ---------------------------------------------------------------------------

def create_expense_item(user_id: int, travel_id: str, data: dict) -> str:
    new_id = generate_id()
    data = _strip_client_currency_fields(_sanitize(data))
    data["id"] = new_id
    compute_derived("expenses", data)
    with db() as conn:
        conn.execute(
            "INSERT INTO expenses (id, user_id, travel_id, data) VALUES (?, ?, ?, ?)",
            (new_id, user_id, travel_id, json.dumps(data)),
        )
    return new_id


def update_expense_item(user_id: int, item_id: str, data: dict) -> bool:
    return _update_flat_record("expenses", user_id, item_id, data)


def delete_expense_item(user_id: int, item_id: str) -> bool:
    with db() as conn:
        cur = conn.execute(
            "DELETE FROM expenses WHERE id = ? AND user_id = ?",
            (item_id, user_id),
        )
    return cur.rowcount > 0


# ---------------------------------------------------------------------------
# Photos (DB records)
# ---------------------------------------------------------------------------

def create_photo(user_id: int, travel_id: str, data: dict) -> str:
    new_id = generate_id()
    data = _sanitize(data)
    data["id"] = new_id
    with db() as conn:
        conn.execute(
            "INSERT INTO photos (id, user_id, travel_id, data) VALUES (?, ?, ?, ?)",
            (new_id, user_id, travel_id, json.dumps(data)),
        )
    return new_id


def find_duplicate_photo(user_id: int, file_size: int) -> Optional[str]:
    """Return the id of an existing photo uploaded with the same original file
    size, if any — a cheap, no-hash signal for an accidental re-upload of the
    same file (across any of the user's travels). Not a perceptual/content
    match: two different photos that happen to share a byte count would also
    match, which is an acceptable false-positive rate for a "heads up" nudge."""
    with db() as conn:
        rows = conn.execute("SELECT id, data FROM photos WHERE user_id = ?", (user_id,)).fetchall()
    for row in rows:
        try:
            if json.loads(row["data"]).get("fileSize") == file_size:
                return row["id"]
        except (TypeError, json.JSONDecodeError):
            continue
    return None


def update_photo(user_id: int, item_id: str, data: dict) -> bool:
    return _update_flat_record("photos", user_id, item_id, data)


def delete_photo(user_id: int, item_id: str) -> bool:
    with db() as conn:
        cur = conn.execute(
            "DELETE FROM photos WHERE id = ? AND user_id = ?",
            (item_id, user_id),
        )
    return cur.rowcount > 0


def get_photo(user_id: int, item_id: str) -> Optional[dict]:
    with db() as conn:
        row = conn.execute(
            "SELECT data FROM photos WHERE id = ? AND user_id = ?",
            (item_id, user_id),
        ).fetchone()
    if row:
        return json.loads(row["data"])
    return None


def count_photos(user_id: int) -> int:
    with db() as conn:
        return conn.execute(
            "SELECT COUNT(*) FROM photos WHERE user_id = ?", (user_id,)
        ).fetchone()[0]


def wipe_gallery(user_id: int) -> dict:
    """Delete every row (and its file + thumbnail) from the "photos" table for
    one user — the gallery only. Cover images, accommodation photos, souvenir
    images and any other embedded media live in different tables/fields and
    are never touched here."""
    with db() as conn:
        rows = conn.execute(
            "SELECT id, data FROM photos WHERE user_id = ?", (user_id,)
        ).fetchall()
        deleted_ids: list[str] = []
        for row in rows:
            data = json.loads(row["data"])
            url = data.get("url") or data.get("imagePath")
            if url:
                delete_image(url)
                _delete_thumbnail_for(url)
            deleted_ids.append(row["id"])
        conn.execute("DELETE FROM photos WHERE user_id = ?", (user_id,))
    return {"deletedCount": len(deleted_ids), "deletedIds": deleted_ids}


def _delete_thumbnail_for(image_url: str) -> None:
    """delete_image() only removes the original — the ".thumbnails/<stem>.webp"
    companion made by upload_image() would otherwise become an orphan file
    (harmless: the scheduled cleanup in main.py sweeps those too, but wipe_gallery
    can just as easily leave nothing behind)."""
    prefix = "/api/images/"
    image_url = strip_media_signature(image_url) or ""
    if not image_url.startswith(prefix):
        return
    rel = image_url[len(prefix):]
    thumb = ((settings.images_path / rel).parent / ".thumbnails" / f"{Path(rel).stem}.webp").resolve()
    try:
        thumb.relative_to(settings.images_path.resolve())
    except ValueError:
        return
    if thumb.exists() and thumb.is_file():
        thumb.unlink()


# ---------------------------------------------------------------------------
# Accommodation (embedded in travel JSON)
# ---------------------------------------------------------------------------

def _get_travel_data(conn, user_id: int, travel_id: str) -> Optional[dict]:
    row = conn.execute(
        "SELECT data FROM travels WHERE id = ? AND user_id = ?",
        (travel_id, user_id),
    ).fetchone()
    if row:
        return json.loads(row["data"])
    return None


def _save_travel_data(conn, user_id: int, travel_id: str, data: dict) -> None:
    conn.execute(
        "UPDATE travels SET data = ? WHERE id = ? AND user_id = ?",
        (json.dumps(data), travel_id, user_id),
    )


def add_accommodation(user_id: int, travel_id: str, data: dict) -> str:
    new_id = generate_id()
    data = _strip_client_currency_fields(_sanitize(data))
    data["id"] = new_id
    compute_accommodation(data)
    with db() as conn:
        travel = _get_travel_data(conn, user_id, travel_id)
        if travel is None:
            raise ValueError("Travel not found")
        accommodations = travel.get("accommodation") or []
        accommodations.append(data)
        travel["accommodation"] = accommodations
        _save_travel_data(conn, user_id, travel_id, travel)
    return new_id


def update_accommodation(user_id: int, travel_id: str, acc_id: str, data: dict) -> bool:
    with db() as conn:
        travel = _get_travel_data(conn, user_id, travel_id)
        if travel is None:
            return False
        accommodations = travel.get("accommodation") or []
        updated = False
        for i, item in enumerate(accommodations):
            if item.get("id") == acc_id:
                merged = _merge_preserve(item, _strip_client_currency_fields(_sanitize(data)))
                merged["id"] = acc_id
                compute_accommodation(merged)
                accommodations[i] = merged
                updated = True
                break
        if not updated:
            return False
        travel["accommodation"] = accommodations
        _save_travel_data(conn, user_id, travel_id, travel)
    return True


def delete_accommodation(user_id: int, travel_id: str, acc_id: str) -> bool:
    with db() as conn:
        travel = _get_travel_data(conn, user_id, travel_id)
        if travel is None:
            return False
        accommodations = travel.get("accommodation") or []
        new_list = [a for a in accommodations if a.get("id") != acc_id]
        if len(new_list) == len(accommodations):
            return False
        travel["accommodation"] = new_list
        _save_travel_data(conn, user_id, travel_id, travel)
    return True


# ---------------------------------------------------------------------------
# Image file operations
# ---------------------------------------------------------------------------

def _needs_jpeg_conversion(file_bytes: bytes, filename: str) -> bool:
    if Path(filename).suffix.lower() in _CONVERT_TO_JPEG_EXTS:
        return True
    return file_bytes[4:8] == b"ftyp" and file_bytes[8:12] in _CONVERT_TO_JPEG_BRANDS


def upload_image(
    user_id: int,
    travel_id: str,
    file_bytes: bytes,
    filename: str,
    subfolder: str = "misc",
) -> str:
    safe_name = Path(filename).name

    # HEIC/HEIF/AVIF get converted to JPEG up front (see _CONVERT_TO_JPEG_EXTS).
    # Separately, any image over 1 MB (regardless
    # of format) gets downscaled to at most 3000px on its longest side and heavily
    # recompressed — the stored "original" only needs to be good enough for the
    # lightbox, not archival quality, and keeping multi-MB photos around bloats
    # storage and slows every gallery load.
    needs_jpeg = _needs_jpeg_conversion(file_bytes, safe_name)
    is_oversized = len(file_bytes) > _MAX_ORIGINAL_SIZE
    if needs_jpeg or is_oversized:
        try:
            from PIL import Image, ImageOps

            with Image.open(io.BytesIO(file_bytes)) as img:
                img = ImageOps.exif_transpose(img)
                # exif_transpose already reset the orientation tag; keep the
                # rest (camera, exposure, GPS) so the viewer can still read it
                exif = img.getexif()
                if img.mode not in ("RGB", "L"):
                    img = img.convert("RGB")
                if is_oversized:
                    img.thumbnail((_MAX_ORIGINAL_DIMENSION, _MAX_ORIGINAL_DIMENSION), Image.Resampling.LANCZOS)
                buf = io.BytesIO()
                save_kwargs = {"quality": 80 if is_oversized else 92}
                if exif:
                    exif[274] = 1
                    save_kwargs["exif"] = exif.tobytes()
                icc = img.info.get("icc_profile")
                if icc:
                    save_kwargs["icc_profile"] = icc
                img.save(buf, "JPEG", **save_kwargs)
                file_bytes = buf.getvalue()
            safe_name = Path(safe_name).stem + ".jpg"
        except Exception:
            pass  # conversion failed — store the original bytes as a last resort

    unique_name = f"{uuid.uuid4().hex[:12]}_{safe_name}"

    dest_dir = settings.images_path / "uploads" / str(user_id) / subfolder
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest_file = dest_dir / unique_name

    dest_file.write_bytes(file_bytes)

    # Generate thumbnail if PIL is available
    thumb_dir = settings.images_path / "uploads" / str(user_id) / subfolder / ".thumbnails"
    thumb_name = Path(unique_name).stem + ".webp"
    thumb_file = thumb_dir / thumb_name
    try:
        from PIL import Image, ImageOps

        thumb_dir.mkdir(parents=True, exist_ok=True)
        with Image.open(dest_file) as img:
            img = ImageOps.exif_transpose(img)
            img.thumbnail((720, 720), Image.Resampling.LANCZOS)
            if img.mode not in ("RGB", "L"):
                img = img.convert("RGB")
            img.save(thumb_file, "WEBP", quality=84, method=6)
    except Exception:
        # PIL not available or unsupported format — copy original as fallback
        try:
            thumb_dir.mkdir(parents=True, exist_ok=True)
            shutil.copy2(dest_file, thumb_file)
        except Exception:
            pass

    # Signed so the freshly-uploaded photo previews immediately in the still-open
    # edit modal — an unsigned media URL gets rejected by the security middleware.
    return sign_media_url(f"/api/images/uploads/{user_id}/{subfolder}/{unique_name}")


def upload_video(
    user_id: int,
    travel_id: str,
    file_bytes: bytes,
    filename: str,
    subfolder: str = "videos",
) -> str:
    """Like upload_image but skips thumbnail generation — PIL can't read video
    frames, and the previous fallback (copying the raw file as "<name>.webp")
    would silently double storage with a mislabelled, unplayable "thumbnail".
    The gallery renders the video element itself in place of a thumbnail."""
    safe_name = Path(filename).name
    unique_name = f"{uuid.uuid4().hex[:12]}_{safe_name}"

    dest_dir = settings.images_path / "uploads" / str(user_id) / subfolder
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest_file = dest_dir / unique_name
    dest_file.write_bytes(file_bytes)

    return sign_media_url(f"/api/images/uploads/{user_id}/{subfolder}/{unique_name}")


def upload_document(
    user_id: int,
    travel_id: str,
    file_bytes: bytes,
    filename: str,
    subfolder: str = "attachments",
) -> str:
    """Store an arbitrary attachment (PDF, image, ticket, etc.).

    Unlike ``upload_image`` this does not attempt thumbnail generation, so PDFs and
    other non-image documents are stored intact. Files live under the same images
    uploads tree so the existing static route and signed-URL rewriting apply.
    """
    safe_name = Path(filename).name or "attachment.bin"
    # Image attachments are previewed in an <img>, so HEIC/AVIF get the same
    # JPEG conversion as photos; PDFs and everything else stay byte-for-byte.
    if _needs_jpeg_conversion(file_bytes, safe_name):
        try:
            from PIL import Image, ImageOps

            with Image.open(io.BytesIO(file_bytes)) as img:
                img = ImageOps.exif_transpose(img)
                if img.mode not in ("RGB", "L"):
                    img = img.convert("RGB")
                buf = io.BytesIO()
                img.save(buf, "JPEG", quality=90)
                file_bytes = buf.getvalue()
            safe_name = Path(safe_name).stem + ".jpg"
        except Exception:
            pass  # unreadable — keep the original bytes
    unique_name = f"{uuid.uuid4().hex[:12]}_{safe_name}"

    dest_dir = settings.images_path / "uploads" / str(user_id) / subfolder
    dest_dir.mkdir(parents=True, exist_ok=True)
    (dest_dir / unique_name).write_bytes(file_bytes)

    # Signed so a ticket/attachment link works immediately in the still-open
    # edit modal, before the entity (and its re-signed GET response) is saved.
    return sign_media_url(f"/api/images/uploads/{user_id}/{subfolder}/{unique_name}")


def delete_image(image_url: str) -> bool:
    prefix = "/api/images/"
    image_url = strip_media_signature(image_url) or ""
    if not image_url.startswith(prefix):
        return False
    rel = image_url[len(prefix):]
    target = (settings.images_path / rel).resolve()
    try:
        target.relative_to(settings.images_path.resolve())
    except ValueError:
        return False
    if target.exists() and target.is_file():
        target.unlink()
        return True
    return False
