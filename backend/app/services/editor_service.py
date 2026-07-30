import json
import math
import shutil
import uuid
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Optional

from ..config import settings
from ..database import db
from .derived_fields import compute_accommodation, compute_derived, compute_timeline_event
from .media_security import sign_media_url


def generate_id() -> str:
    return uuid.uuid4().hex[:12]


# ---------------------------------------------------------------------------
# Travels
# ---------------------------------------------------------------------------

def create_travel(user_id: int, data: dict) -> str:
    new_id = generate_id()
    data["id"] = new_id
    with db() as conn:
        conn.execute(
            "INSERT INTO travels (id, user_id, data) VALUES (?, ?, ?)",
            (new_id, user_id, json.dumps(data)),
        )
    return new_id


def update_travel(user_id: int, item_id: str, data: dict) -> bool:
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
            for key in ("accommodation", "timeline", "visitedCities", "odwiedzone_miasta", "coverImage", "coverThumbnail"):
                if key in existing and key not in data:
                    data[key] = existing[key]
        cur = conn.execute(
            "UPDATE travels SET data = ? WHERE id = ? AND user_id = ?",
            (json.dumps(data), item_id, user_id),
        )
    return cur.rowcount > 0


def delete_travel(user_id: int, item_id: str) -> bool:
    with db() as conn:
        # Cascade delete related records
        for table in ("flights", "car_trips", "other_transports", "souvenirs", "photos"):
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
        merged = _merge_preserve(json.loads(row[0]), data)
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
# 3D models (souvenirs)
# ---------------------------------------------------------------------------

ALLOWED_MODEL_EXTS = {".glb", ".gltf", ".obj", ".stl", ".fbx"}


def upload_model3d(user_id: int, souvenir_id: str, file_bytes: bytes, filename: str) -> Optional[str]:
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_MODEL_EXTS:
        return None

    model_dir = settings.data_path / "assets" / "models3d" / "uploads" / str(user_id)
    model_dir.mkdir(parents=True, exist_ok=True)

    safe_name = f"{souvenir_id}_{uuid.uuid4().hex[:6]}{ext}"
    dest = model_dir / safe_name
    dest.write_bytes(file_bytes)

    url = f"/api/models3d/uploads/{user_id}/{safe_name}"

    with db() as conn:
        row = conn.execute("SELECT data FROM souvenirs WHERE id=? AND user_id=?", (souvenir_id, user_id)).fetchone()
        if not row:
            dest.unlink(missing_ok=True)
            return None
        data = json.loads(row[0])
        old_path = data.get("model3dPath")
        if old_path:
            _delete_model3d_file(old_path)
        data["model3dPath"] = url
        conn.execute("UPDATE souvenirs SET data=? WHERE id=? AND user_id=?", (json.dumps(data), souvenir_id, user_id))

    # Stored value stays the canonical path; only the URL handed back to the
    # caller (for an immediate in-editor preview) is signed — media routes
    # reject unsigned requests, and the GET-read path signs fresh on every read.
    return sign_media_url(url)


def delete_model3d(user_id: int, souvenir_id: str) -> bool:
    with db() as conn:
        row = conn.execute("SELECT data FROM souvenirs WHERE id=? AND user_id=?", (souvenir_id, user_id)).fetchone()
        if not row:
            return False
        data = json.loads(row[0])
        old_path = data.pop("model3dPath", None)
        if old_path:
            _delete_model3d_file(old_path)
        conn.execute("UPDATE souvenirs SET data=? WHERE id=? AND user_id=?", (json.dumps(data), souvenir_id, user_id))
    return True


def _delete_model3d_file(url: str) -> None:
    try:
        rel = url.removeprefix("/api/models3d/")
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


def reassign_timeline_event(user_id: int, from_travel_id: str, event_id: str, to_travel_id: str) -> bool:
    """Move a timeline event from one travel's JSON to another."""
    with db() as conn:
        src_row = conn.execute("SELECT data FROM travels WHERE id=? AND user_id=?", (from_travel_id, user_id)).fetchone()
        dst_row = conn.execute("SELECT data FROM travels WHERE id=? AND user_id=?", (to_travel_id, user_id)).fetchone()
    if not src_row or not dst_row:
        return False
    src = json.loads(src_row[0])
    dst = json.loads(dst_row[0])
    events = src.get("timeline", [])
    target = next((e for e in events if e.get("id") == event_id), None)
    if not target:
        return False
    src["timeline"] = [e for e in events if e.get("id") != event_id]
    dst.setdefault("timeline", []).append(target)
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


def bulk_delete_timeline(user_id: int, items: list[dict]) -> int:
    """items: [{travel_id, event_id}]"""
    count = 0
    travel_updates: dict[str, str] = {}
    with db() as conn:
        by_travel: dict[str, list[str]] = {}
        for item in items:
            tid, eid = item["travel_id"], item["event_id"]
            by_travel.setdefault(tid, []).append(eid)
        for tid, event_ids in by_travel.items():
            row = conn.execute("SELECT data FROM travels WHERE id=? AND user_id=?", (tid, user_id)).fetchone()
            if not row:
                continue
            travel = json.loads(row[0])
            before = len(travel.get("timeline", []))
            travel["timeline"] = [e for e in travel.get("timeline", []) if e.get("id") not in event_ids]
            count += before - len(travel["timeline"])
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
        rel = url.removeprefix("/api/gpx/")
        path = settings.data_path / "assets" / "gpx" / rel
        if path.exists() and path.is_relative_to(settings.data_path / "assets" / "gpx"):
            path.unlink()
    except Exception:
        pass


# ---------------------------------------------------------------------------
# Souvenirs
# ---------------------------------------------------------------------------

def create_souvenir(user_id: int, travel_id: str, data: dict) -> str:
    new_id = generate_id()
    data["id"] = new_id
    compute_derived("souvenirs", data)
    with db() as conn:
        conn.execute(
            "INSERT INTO souvenirs (id, user_id, travel_id, data) VALUES (?, ?, ?, ?)",
            (new_id, user_id, travel_id, json.dumps(data)),
        )
    return new_id


def update_souvenir(user_id: int, item_id: str, data: dict) -> bool:
    return _update_flat_record("souvenirs", user_id, item_id, data)


def delete_souvenir(user_id: int, item_id: str) -> bool:
    with db() as conn:
        cur = conn.execute(
            "DELETE FROM souvenirs WHERE id = ? AND user_id = ?",
            (item_id, user_id),
        )
    return cur.rowcount > 0


# ---------------------------------------------------------------------------
# Photos (DB records)
# ---------------------------------------------------------------------------

def create_photo(user_id: int, travel_id: str, data: dict) -> str:
    new_id = generate_id()
    data["id"] = new_id
    with db() as conn:
        conn.execute(
            "INSERT INTO photos (id, user_id, travel_id, data) VALUES (?, ?, ?, ?)",
            (new_id, user_id, travel_id, json.dumps(data)),
        )
    return new_id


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
                merged = _merge_preserve(item, data)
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
# Timeline events (embedded in travel JSON)
# ---------------------------------------------------------------------------

def add_timeline_event(user_id: int, travel_id: str, data: dict) -> str:
    new_id = generate_id()
    data["id"] = new_id
    compute_timeline_event(data)
    with db() as conn:
        travel = _get_travel_data(conn, user_id, travel_id)
        if travel is None:
            raise ValueError("Travel not found")
        timeline = travel.get("timeline") or []
        timeline.append(data)
        travel["timeline"] = timeline
        _save_travel_data(conn, user_id, travel_id, travel)
    return new_id


def update_timeline_event(user_id: int, travel_id: str, event_id: str, data: dict) -> bool:
    with db() as conn:
        travel = _get_travel_data(conn, user_id, travel_id)
        if travel is None:
            return False
        timeline = travel.get("timeline") or []
        updated = False
        for i, item in enumerate(timeline):
            if item.get("id") == event_id:
                merged = _merge_preserve(item, data)
                merged["id"] = event_id
                compute_timeline_event(merged)
                timeline[i] = merged
                updated = True
                break
        if not updated:
            return False
        travel["timeline"] = timeline
        _save_travel_data(conn, user_id, travel_id, travel)
    return True


def delete_timeline_event(user_id: int, travel_id: str, event_id: str) -> bool:
    with db() as conn:
        travel = _get_travel_data(conn, user_id, travel_id)
        if travel is None:
            return False
        timeline = travel.get("timeline") or []
        new_list = [e for e in timeline if e.get("id") != event_id]
        if len(new_list) == len(timeline):
            return False
        travel["timeline"] = new_list
        _save_travel_data(conn, user_id, travel_id, travel)
    return True


def delete_timeline_event_by_match(user_id: int, travel_id: str, name: str, date: str) -> bool:
    """Delete the first timeline entry matching name+date that has no id (legacy imported data)."""
    with db() as conn:
        travel = _get_travel_data(conn, user_id, travel_id)
        if travel is None:
            return False
        timeline = travel.get("timeline") or []
        idx_to_delete = next(
            (i for i, e in enumerate(timeline)
             if not e.get("id") and e.get("name") == name and e.get("date") == date),
            None,
        )
        if idx_to_delete is None:
            # Fallback: match any entry with this name+date (including ones with id)
            idx_to_delete = next(
                (i for i, e in enumerate(timeline)
                 if e.get("name") == name and e.get("date") == date),
                None,
            )
        if idx_to_delete is None:
            return False
        timeline.pop(idx_to_delete)
        travel["timeline"] = timeline
        _save_travel_data(conn, user_id, travel_id, travel)
    return True


# ---------------------------------------------------------------------------
# Image file operations
# ---------------------------------------------------------------------------

def upload_image(
    user_id: int,
    travel_id: str,
    file_bytes: bytes,
    filename: str,
    subfolder: str = "misc",
) -> str:
    safe_name = Path(filename).name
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
    unique_name = f"{uuid.uuid4().hex[:12]}_{safe_name}"

    dest_dir = settings.images_path / "uploads" / str(user_id) / subfolder
    dest_dir.mkdir(parents=True, exist_ok=True)
    (dest_dir / unique_name).write_bytes(file_bytes)

    # Signed so a ticket/attachment link works immediately in the still-open
    # edit modal, before the entity (and its re-signed GET response) is saved.
    return sign_media_url(f"/api/images/uploads/{user_id}/{subfolder}/{unique_name}")


def delete_image(image_url: str) -> bool:
    prefix = "/api/images/"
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
