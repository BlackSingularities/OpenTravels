import json
import shutil
import uuid
from pathlib import Path
from typing import Optional

from ..config import settings
from ..database import db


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
    with db() as conn:
        conn.execute(
            "INSERT INTO flights (id, user_id, travel_id, data) VALUES (?, ?, ?, ?)",
            (new_id, user_id, travel_id, json.dumps(data)),
        )
    return new_id


def update_flight(user_id: int, item_id: str, data: dict) -> bool:
    data["id"] = item_id
    with db() as conn:
        cur = conn.execute(
            "UPDATE flights SET data = ? WHERE id = ? AND user_id = ?",
            (json.dumps(data), item_id, user_id),
        )
    return cur.rowcount > 0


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
    with db() as conn:
        conn.execute(
            "INSERT INTO car_trips (id, user_id, travel_id, data) VALUES (?, ?, ?, ?)",
            (new_id, user_id, travel_id, json.dumps(data)),
        )
    return new_id


def update_car_trip(user_id: int, item_id: str, data: dict) -> bool:
    data["id"] = item_id
    with db() as conn:
        cur = conn.execute(
            "UPDATE car_trips SET data = ? WHERE id = ? AND user_id = ?",
            (json.dumps(data), item_id, user_id),
        )
    return cur.rowcount > 0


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
    with db() as conn:
        conn.execute(
            "INSERT INTO other_transports (id, user_id, travel_id, data) VALUES (?, ?, ?, ?)",
            (new_id, user_id, travel_id, json.dumps(data)),
        )
    return new_id


def update_other_transport(user_id: int, item_id: str, data: dict) -> bool:
    data["id"] = item_id
    with db() as conn:
        cur = conn.execute(
            "UPDATE other_transports SET data = ? WHERE id = ? AND user_id = ?",
            (json.dumps(data), item_id, user_id),
        )
    return cur.rowcount > 0


def delete_other_transport(user_id: int, item_id: str) -> bool:
    with db() as conn:
        cur = conn.execute(
            "DELETE FROM other_transports WHERE id = ? AND user_id = ?",
            (item_id, user_id),
        )
    return cur.rowcount > 0


# ---------------------------------------------------------------------------
# GPX files
# ---------------------------------------------------------------------------

_TABLE_MAP = {
    "flight": "flights",
    "car_trip": "car_trips",
    "other_transport": "other_transports",
}


def upload_gpx(user_id: int, transport_type: str, item_id: str, file_bytes: bytes, filename: str) -> Optional[str]:
    table = _TABLE_MAP.get(transport_type)
    if not table:
        return None

    gpx_dir = settings.data_path / "assets" / "gpx" / "uploads" / str(user_id)
    gpx_dir.mkdir(parents=True, exist_ok=True)

    safe_name = f"{item_id}_{uuid.uuid4().hex[:6]}.gpx"
    dest = gpx_dir / safe_name
    dest.write_bytes(file_bytes)

    url = f"/api/gpx/uploads/{user_id}/{safe_name}"

    with db() as conn:
        row = conn.execute(f"SELECT data FROM {table} WHERE id=? AND user_id=?", (item_id, user_id)).fetchone()
        if not row:
            return None
        data = json.loads(row[0])
        # Remove old GPX file if exists
        old_url = data.get("gpxUrl")
        if old_url:
            _delete_gpx_file(old_url)
        data["gpxUrl"] = url
        conn.execute(f"UPDATE {table} SET data=? WHERE id=? AND user_id=?", (json.dumps(data), item_id, user_id))

    return url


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
    with db() as conn:
        conn.execute(
            "INSERT INTO souvenirs (id, user_id, travel_id, data) VALUES (?, ?, ?, ?)",
            (new_id, user_id, travel_id, json.dumps(data)),
        )
    return new_id


def update_souvenir(user_id: int, item_id: str, data: dict) -> bool:
    data["id"] = item_id
    with db() as conn:
        cur = conn.execute(
            "UPDATE souvenirs SET data = ? WHERE id = ? AND user_id = ?",
            (json.dumps(data), item_id, user_id),
        )
    return cur.rowcount > 0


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
    data["id"] = item_id
    with db() as conn:
        cur = conn.execute(
            "UPDATE photos SET data = ? WHERE id = ? AND user_id = ?",
            (json.dumps(data), item_id, user_id),
        )
    return cur.rowcount > 0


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
    data["id"] = acc_id
    with db() as conn:
        travel = _get_travel_data(conn, user_id, travel_id)
        if travel is None:
            return False
        accommodations = travel.get("accommodation") or []
        updated = False
        for i, item in enumerate(accommodations):
            if item.get("id") == acc_id:
                accommodations[i] = data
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
    data["id"] = event_id
    with db() as conn:
        travel = _get_travel_data(conn, user_id, travel_id)
        if travel is None:
            return False
        timeline = travel.get("timeline") or []
        updated = False
        for i, item in enumerate(timeline):
            if item.get("id") == event_id:
                timeline[i] = data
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

    return f"/api/images/uploads/{user_id}/{subfolder}/{unique_name}"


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
