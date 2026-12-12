"""Admin media management: find unused uploaded images, crop, and replace them in place.

Scope is intentionally limited to ``assets/images/uploads`` — the tree that holds every
user-uploaded photo, souvenir image, cover image and document attachment (see
``editor_service.upload_image`` / ``upload_document``). Bundled/legacy assets outside that
tree are never touched by this module.
"""
import io
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

from PIL import Image, ImageOps

from ..config import settings
from ..database import get_connection, db
from .media_security import sign_media_url

_TABLES = ("travels", "photos", "souvenirs", "expenses", "flights", "car_trips", "other_transports")
_THUMB_SIZE = 720


class MediaError(Exception):
    """Raised for invalid paths / files — callers translate this to an HTTP error."""


def _uploads_root() -> Path:
    return settings.images_path / "uploads"


def _resolve_upload_path(rel_path: str) -> Path:
    """Resolve a client-supplied relative path, ensuring it stays inside uploads/."""
    uploads_root = _uploads_root().resolve()
    candidate = (settings.images_path / rel_path).resolve()
    try:
        candidate.relative_to(uploads_root)
    except ValueError:
        raise MediaError("Ścieżka poza katalogiem uploads")
    return candidate


def _collect_referenced_paths() -> set:
    """Recursively scan every JSON blob in the DB for '/api/images/...' strings.

    Field-name agnostic on purpose: covers coverImage, accommodation/timeline photos
    and attachments, photo imagePath/url, souvenir imagePath/thumbnailPath, transport
    ticketUrls/ticketFile/attachments — anything that ever holds an image path.
    """
    referenced: set = set()
    prefix = "/api/images/"

    def walk(obj):
        if isinstance(obj, str):
            if obj.startswith(prefix):
                referenced.add(obj[len(prefix):].split("?")[0])
        elif isinstance(obj, list):
            for item in obj:
                walk(item)
        elif isinstance(obj, dict):
            for v in obj.values():
                walk(v)

    conn = get_connection()
    try:
        queries = [f"SELECT data FROM {table}" for table in _TABLES]
        # Undoing an accepted change may bring these files back.
        queries.append("SELECT undo AS data FROM change_batches WHERE undo IS NOT NULL")
        for query in queries:
            for row in conn.execute(query).fetchall():
                try:
                    walk(json.loads(row["data"]))
                except (TypeError, json.JSONDecodeError):
                    continue
    finally:
        conn.close()

    return referenced


@dataclass
class MediaItem:
    path: str
    url: str
    thumbnail_url: Optional[str]
    filename: str
    user_id: Optional[str]
    subfolder: Optional[str]
    size_bytes: int
    modified_at: float
    referenced: bool

    def to_dict(self) -> dict:
        return {
            "path": self.path,
            "url": sign_media_url(self.url),
            "thumbnailUrl": sign_media_url(self.thumbnail_url) if self.thumbnail_url else None,
            "filename": self.filename,
            "userId": self.user_id,
            "subfolder": self.subfolder,
            "sizeBytes": self.size_bytes,
            "modifiedAt": self.modified_at,
            "referenced": self.referenced,
        }


def list_media() -> dict:
    """Return every uploaded file plus which of them are unreferenced, and any
    orphaned thumbnails (thumbnail cache entries whose source image is gone)."""
    referenced = _collect_referenced_paths()
    root = settings.images_path
    uploads_root = _uploads_root()

    items: list = []
    orphan_thumbs: list = []

    if uploads_root.exists():
        for path in sorted(uploads_root.rglob("*")):
            if not path.is_file():
                continue
            rel = path.relative_to(root).as_posix()
            parts = path.relative_to(uploads_root).parts

            if ".thumbnails" in parts:
                # Orphan check: does the source image still exist alongside it?
                thumb_dir = path.parent
                source_dir = thumb_dir.parent
                stem = path.stem
                has_source = source_dir.exists() and any(
                    p.stem == stem for p in source_dir.iterdir() if p.is_file()
                )
                if not has_source:
                    stat = path.stat()
                    orphan_thumbs.append({
                        "path": rel,
                        "url": sign_media_url(f"/api/images/{rel}"),
                        "sizeBytes": stat.st_size,
                        "modifiedAt": stat.st_mtime,
                    })
                continue

            stat = path.stat()
            thumb_path = path.parent / ".thumbnails" / f"{path.stem}.webp"
            user_id = parts[0] if len(parts) > 0 else None
            subfolder = parts[1] if len(parts) > 1 else None

            items.append(MediaItem(
                path=rel,
                url=f"/api/images/{rel}",
                thumbnail_url=f"/api/images/{thumb_path.relative_to(root).as_posix()}" if thumb_path.exists() else None,
                filename=path.name,
                user_id=user_id,
                subfolder=subfolder,
                size_bytes=stat.st_size,
                modified_at=stat.st_mtime,
                referenced=rel in referenced,
            ).to_dict())

    unused = [i for i in items if not i["referenced"]]
    return {
        "items": items,
        "orphanThumbnails": orphan_thumbs,
        "summary": {
            "totalFiles": len(items),
            "totalSizeBytes": sum(i["sizeBytes"] for i in items),
            "unusedCount": len(unused),
            "unusedSizeBytes": sum(i["sizeBytes"] for i in unused),
            "orphanThumbnailCount": len(orphan_thumbs),
            "orphanThumbnailSizeBytes": sum(t["sizeBytes"] for t in orphan_thumbs),
        },
    }


def delete_unused(paths: list[str]) -> dict:
    """Delete the given files (and their cached thumbnail), but only if they are
    still unreferenced at the moment of deletion — protects against a race where
    something started using the file between listing and the delete click."""
    referenced = _collect_referenced_paths()
    deleted: list[str] = []
    skipped: list[dict] = []

    for rel in paths:
        try:
            candidate = _resolve_upload_path(rel)
        except MediaError:
            skipped.append({"path": rel, "reason": "invalid_path"})
            continue
        if rel in referenced:
            skipped.append({"path": rel, "reason": "now_referenced"})
            continue
        if not candidate.exists() or not candidate.is_file():
            skipped.append({"path": rel, "reason": "not_found"})
            continue
        thumb = candidate.parent / ".thumbnails" / f"{candidate.stem}.webp"
        candidate.unlink()
        if thumb.exists():
            thumb.unlink()
        deleted.append(rel)

    return {"deleted": deleted, "skipped": skipped}


# ---------------------------------------------------------------------------
# Dangling references — the inverse scan: DB records pointing at files that no
# longer exist on disk (as opposed to list_media(), which finds files with no
# DB record). Distinct from list_media() because it's entity-aware: it reports
# which record/field is broken, not just which file is unreferenced.
# ---------------------------------------------------------------------------

_SINGLE_MEDIA_FIELDS = ("imagePath", "thumbnailPath", "model3dPath", "coverImage", "cover-thumbnail")
_LIST_MEDIA_FIELDS = ("attachments", "photos", "ticketUrls")

_ENTITY_LABELS = {
    "photos": "Zdjęcie (galeria)",
    "expenses": "Aktywność / zakup",
    "souvenirs": "Zakup (archiwalny)",
    "flights": "Lot",
    "car_trips": "Przejazd samochodem",
    "other_transports": "Inny transport",
    "travels": "Podróż (okładka)",
    "accommodation": "Nocleg",
}


def _resolve_media_path(url) -> Optional[Path]:
    if not isinstance(url, str) or not url.startswith("/api/"):
        return None
    path = url.split("?", 1)[0]
    if path.startswith("/api/images/"):
        root, rel = settings.images_path, path[len("/api/images/"):]
    elif path.startswith("/api/models3d/legacy/"):
        root, rel = settings.data_path / "data" / "models3d", path[len("/api/models3d/legacy/"):]
    elif path.startswith("/api/models3d/"):
        root, rel = settings.data_path / "assets" / "models3d", path[len("/api/models3d/"):]
    elif path.startswith("/api/gpx/"):
        root, rel = settings.data_path / "assets" / "gpx", path[len("/api/gpx/"):]
    elif path.startswith("/api/tickets/"):
        root, rel = settings.data_path / "data" / "tickets", path[len("/api/tickets/"):]
    else:
        return None
    return root / rel


def _check_fields(data: dict, entity_type: str, entity_id, travel_id, results: list) -> None:
    for field in _SINGLE_MEDIA_FIELDS:
        val = data.get(field)
        if val:
            resolved = _resolve_media_path(val)
            if resolved is not None and not resolved.exists():
                results.append({
                    "entityType": entity_type, "entityLabel": _ENTITY_LABELS.get(entity_type, entity_type),
                    "entityId": entity_id, "travelId": travel_id, "field": field, "value": val,
                })
    for field in _LIST_MEDIA_FIELDS:
        vals = data.get(field)
        if isinstance(vals, list):
            for val in vals:
                resolved = _resolve_media_path(val)
                if resolved is not None and not resolved.exists():
                    results.append({
                        "entityType": entity_type, "entityLabel": _ENTITY_LABELS.get(entity_type, entity_type),
                        "entityId": entity_id, "travelId": travel_id, "field": field, "value": val,
                    })


def find_dangling_references() -> list[dict]:
    """Scan every table for media URLs whose target file no longer exists.

    Field-name aware (unlike ``_collect_referenced_paths``) so the admin UI can
    show which record/field is broken — e.g. "osierocone zdjęcie noclegu" vs
    "osierocone zdjęcie zakupu" — not just a bare list of dead paths.
    """
    results: list = []
    conn = get_connection()
    try:
        for table in ("photos", "expenses", "souvenirs", "flights", "car_trips", "other_transports"):
            for row in conn.execute(f"SELECT id, travel_id, data FROM {table}").fetchall():
                try:
                    data = json.loads(row["data"])
                except (TypeError, json.JSONDecodeError):
                    continue
                if not isinstance(data, dict):
                    continue
                _check_fields(data, table, row["id"], row["travel_id"], results)

        for row in conn.execute("SELECT id, data FROM travels").fetchall():
            try:
                data = json.loads(row["data"])
            except (TypeError, json.JSONDecodeError):
                continue
            if not isinstance(data, dict):
                continue
            _check_fields(data, "travels", row["id"], row["id"], results)
            for acc in data.get("accommodation", []) or []:
                if isinstance(acc, dict):
                    _check_fields(acc, "accommodation", acc.get("id"), row["id"], results)
    finally:
        conn.close()

    return results


def _clear_field(data: dict, field: str, value: str) -> bool:
    if field in _LIST_MEDIA_FIELDS:
        vals = data.get(field)
        if isinstance(vals, list) and value in vals:
            data[field] = [v for v in vals if v != value]
            return True
        return False
    if field in _SINGLE_MEDIA_FIELDS and data.get(field) == value:
        data[field] = None
        return True
    return False


_FLAT_ENTITY_TABLES = ("photos", "expenses", "souvenirs", "flights", "car_trips", "other_transports")


def clear_dangling_references(items: list[dict]) -> dict:
    """Null out (or remove from a list) the given broken field/value on each
    record — never deletes the record itself. Re-checks the field still holds
    the reported value before clearing, so a race with a concurrent edit can't
    wipe data the user just fixed."""
    cleared: list[dict] = []
    skipped: list[dict] = []

    with db() as conn:
        for item in items:
            entity_type = item.get("entityType")
            entity_id = item.get("entityId")
            travel_id = item.get("travelId")
            field = item.get("field")
            value = item.get("value")

            if entity_type == "accommodation":
                row = conn.execute("SELECT data, user_id FROM travels WHERE id=?", (travel_id,)).fetchone()
                if not row:
                    skipped.append(item)
                    continue
                data = json.loads(row["data"])
                changed = False
                for acc in data.get("accommodation", []) or []:
                    if isinstance(acc, dict) and acc.get("id") == entity_id:
                        changed = _clear_field(acc, field, value) or changed
                if changed:
                    conn.execute("UPDATE travels SET data=? WHERE id=? AND user_id=?",
                                 (json.dumps(data), travel_id, row["user_id"]))
                    cleared.append(item)
                else:
                    skipped.append(item)
            elif entity_type == "travels":
                row = conn.execute("SELECT data, user_id FROM travels WHERE id=?", (entity_id,)).fetchone()
                if not row:
                    skipped.append(item)
                    continue
                data = json.loads(row["data"])
                if _clear_field(data, field, value):
                    conn.execute("UPDATE travels SET data=? WHERE id=? AND user_id=?",
                                 (json.dumps(data), entity_id, row["user_id"]))
                    cleared.append(item)
                else:
                    skipped.append(item)
            elif entity_type in _FLAT_ENTITY_TABLES:
                row = conn.execute(f"SELECT data, user_id FROM {entity_type} WHERE id=?", (entity_id,)).fetchone()
                if not row:
                    skipped.append(item)
                    continue
                data = json.loads(row["data"])
                if _clear_field(data, field, value):
                    conn.execute(f"UPDATE {entity_type} SET data=? WHERE id=? AND user_id=?",
                                 (json.dumps(data), entity_id, row["user_id"]))
                    cleared.append(item)
                else:
                    skipped.append(item)
            else:
                skipped.append(item)

    return {"cleared": cleared, "skipped": skipped}


def delete_orphan_thumbnails(paths: list[str]) -> dict:
    deleted: list[str] = []
    skipped: list[dict] = []
    for rel in paths:
        try:
            candidate = _resolve_upload_path(rel)
        except MediaError:
            skipped.append({"path": rel, "reason": "invalid_path"})
            continue
        if ".thumbnails" not in candidate.parts:
            skipped.append({"path": rel, "reason": "not_a_thumbnail"})
            continue
        if not candidate.exists():
            skipped.append({"path": rel, "reason": "not_found"})
            continue
        candidate.unlink()
        deleted.append(rel)
    return {"deleted": deleted, "skipped": skipped}


def run_scheduled_cleanup() -> dict:
    """Full unattended sweep: unreferenced upload files + orphaned thumbnail
    cache entries. Reuses the exact same list/delete functions the admin
    "Media Manager" panel calls by hand — deletion still re-checks that a file
    is unreferenced at the moment it's removed, so a photo that started being
    used between the scan and the delete is skipped, not destroyed.

    Called on a timer (see main.py) so nobody has to remember to click the
    button; every run's result is logged for an audit trail."""
    listing = list_media()
    unused_paths = [item["path"] for item in listing["items"] if not item["referenced"]]
    unused_result = delete_unused(unused_paths) if unused_paths else {"deleted": [], "skipped": []}

    orphan_paths = [item["path"] for item in listing["orphanThumbnails"]]
    orphan_result = delete_orphan_thumbnails(orphan_paths) if orphan_paths else {"deleted": [], "skipped": []}

    return {
        "unusedDeleted": unused_result["deleted"],
        "unusedSkipped": unused_result["skipped"],
        "orphanThumbnailsDeleted": orphan_result["deleted"],
        "orphanThumbnailsSkipped": orphan_result["skipped"],
    }


def _regenerate_thumbnail(image_path: Path) -> None:
    thumb_dir = image_path.parent / ".thumbnails"
    thumb_file = thumb_dir / f"{image_path.stem}.webp"
    try:
        thumb_dir.mkdir(parents=True, exist_ok=True)
        with Image.open(image_path) as img:
            img = ImageOps.exif_transpose(img)
            img.thumbnail((_THUMB_SIZE, _THUMB_SIZE), Image.Resampling.LANCZOS)
            if img.mode not in ("RGB", "L"):
                img = img.convert("RGB")
            img.save(thumb_file, "WEBP", quality=84, method=6)
    except Exception:
        pass


def crop_image(rel_path: str, x: float, y: float, width: float, height: float) -> dict:
    candidate = _resolve_upload_path(rel_path)
    if not candidate.exists() or not candidate.is_file():
        raise MediaError("Plik nie istnieje")

    with Image.open(candidate) as img:
        img = ImageOps.exif_transpose(img)
        img_w, img_h = img.size
        left = max(0, min(int(round(x)), img_w - 1))
        top = max(0, min(int(round(y)), img_h - 1))
        right = max(left + 1, min(int(round(x + width)), img_w))
        bottom = max(top + 1, min(int(round(y + height)), img_h))
        cropped = img.crop((left, top, right, bottom)).copy()

    if candidate.suffix.lower() in (".jpg", ".jpeg") and cropped.mode not in ("RGB", "L"):
        cropped = cropped.convert("RGB")
    cropped.save(candidate)

    _regenerate_thumbnail(candidate)

    return {
        "path": rel_path,
        "width": cropped.width,
        "height": cropped.height,
        "sizeBytes": candidate.stat().st_size,
    }


def replace_image(rel_path: str, file_bytes: bytes) -> dict:
    candidate = _resolve_upload_path(rel_path)
    if not candidate.exists() or not candidate.is_file():
        raise MediaError("Plik nie istnieje")

    try:
        with Image.open(io.BytesIO(file_bytes)) as test_img:
            test_img.verify()
    except Exception:
        raise MediaError("Nieprawidłowy plik obrazu")

    candidate.write_bytes(file_bytes)
    _regenerate_thumbnail(candidate)

    with Image.open(candidate) as img:
        width, height = img.size

    return {
        "path": rel_path,
        "width": width,
        "height": height,
        "sizeBytes": len(file_bytes),
    }
