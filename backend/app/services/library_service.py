"""Photo library linked from the NAS.

The share is mounted read-only into the container; this module indexes it and
**never copies an original**. A `library_items` row is a pointer to a file on
the share plus the metadata read out of it once: when the frame was taken,
which camera it came from, and its GPS fix when the file carries one. Only
small preview thumbnails are written to disk, so scrolling the gallery does not
pull full frames over SMB.

Folder layout on this NAS is `<root>/<Aparat>/<YYYY>/<MM - Miesiąc>/<DD>/…`,
but nothing depends on it: the date comes from EXIF when present, from the path
when it does not, and from the file's own timestamp as a last resort. Items
without GPS are indexed all the same — they simply do not appear on the map
until someone gives them coordinates, which is stored as `gps_source='manual'`
and survives every later rescan.
"""

from __future__ import annotations

import hashlib
import logging
import os
import re
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

from ..config import settings
from ..database import db
from .media_security import sign_media_url

logger = logging.getLogger("travels.library")

# ── what counts as media ──────────────────────────────────────────────────────

PHOTO_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".tif", ".tiff", ".bmp", ".gif", ".avif"}
VIDEO_EXTS = {".mp4", ".mov", ".m4v", ".avi", ".mkv", ".mts", ".m2ts", ".webm", ".mpg", ".mpeg", ".3gp"}
# Raw negatives: indexed only when a sibling JPEG is missing would still leave
# nothing to show, so they are counted and skipped rather than half-supported.
RAW_EXTS = {".arw", ".dng", ".nef", ".cr2", ".cr3", ".raf", ".orf", ".rw2", ".pef", ".srw", ".acr", ".xmp"}

_SKIP_DIRS = {"@eaDir", ".thumbnails", ".Trash", "#recycle", "$RECYCLE.BIN", ".@__thumb", "__MACOSX"}

_THUMB_SIZE = 480


# ── paths and safety ──────────────────────────────────────────────────────────

def library_roots() -> List[Path]:
    return [Path(r) for r in settings.library_roots]


def roots_status() -> List[Dict[str, Any]]:
    """What the server can actually see — the first thing to check when the
    library looks empty (an unmounted share looks exactly like an empty one)."""
    out = []
    for root in library_roots():
        exists = root.exists() and root.is_dir()
        entries = 0
        if exists:
            try:
                entries = sum(1 for _ in os.scandir(root))
            except OSError:
                exists = False
        out.append({"path": str(root), "exists": exists, "entries": entries})
    return out


def resolve_inside_roots(raw: str) -> Optional[Path]:
    """Resolve a user-supplied path, refusing anything outside the roots."""
    if not raw:
        return None
    try:
        candidate = Path(raw).expanduser().resolve()
    except OSError:
        return None
    for root in library_roots():
        try:
            root_resolved = root.resolve()
        except OSError:
            continue
        if candidate == root_resolved or root_resolved in candidate.parents:
            return candidate
    return None


def browse(raw_path: Optional[str]) -> Dict[str, Any]:
    """One level of the mounted share, for the folder picker in settings."""
    roots = library_roots()
    if not raw_path:
        entries = []
        for root in roots:
            if root.exists():
                entries.append({"name": root.name or str(root), "path": str(root), "isRoot": True})
        return {"path": None, "parent": None, "entries": entries, "roots": [str(r) for r in roots]}

    target = resolve_inside_roots(raw_path)
    if not target or not target.is_dir():
        raise ValueError("Folder spoza udostępnionej biblioteki albo nie istnieje")

    entries: List[Dict[str, Any]] = []
    try:
        for entry in sorted(os.scandir(target), key=lambda e: e.name.lower()):
            if not entry.is_dir(follow_symlinks=False) or entry.name in _SKIP_DIRS or entry.name.startswith("."):
                continue
            entries.append({"name": entry.name, "path": entry.path, "isRoot": False})
    except OSError as exc:
        raise ValueError(f"Nie można odczytać folderu: {exc}") from exc

    parent = None
    if not any(target == r.resolve() for r in roots if r.exists()):
        parent = str(target.parent)
    return {"path": str(target), "parent": parent, "entries": entries, "roots": [str(r) for r in roots]}


# ── folders ───────────────────────────────────────────────────────────────────

def _folder_row(row) -> Dict[str, Any]:
    path = Path(row["path"])
    return {
        "id": row["id"],
        "path": row["path"],
        "label": row["label"] or path.name,
        "enabled": bool(row["enabled"]),
        "createdAt": row["created_at"],
        "lastScanAt": row["last_scan_at"],
        "available": path.exists() and path.is_dir(),
    }


def list_folders(user_id: int) -> List[Dict[str, Any]]:
    with db() as conn:
        rows = conn.execute(
            "SELECT * FROM library_folders WHERE user_id=? ORDER BY label, path", (user_id,)
        ).fetchall()
        counts = {
            r["folder_id"]: r["n"]
            for r in conn.execute(
                "SELECT folder_id, COUNT(*) AS n FROM library_items WHERE user_id=? GROUP BY folder_id",
                (user_id,),
            ).fetchall()
        }
    return [{**_folder_row(r), "items": counts.get(r["id"], 0)} for r in rows]


def add_folder(user_id: int, raw_path: str, label: str = "") -> Dict[str, Any]:
    target = resolve_inside_roots(raw_path)
    if not target or not target.is_dir():
        raise ValueError(
            "Ten folder nie leży w udostępnionej bibliotece. Sprawdź, czy udział NAS jest podmontowany "
            f"w jednym z katalogów: {', '.join(str(r) for r in library_roots())}."
        )
    folder_id = hashlib.sha1(str(target).encode("utf-8")).hexdigest()[:16]
    with db() as conn:
        exists = conn.execute(
            "SELECT 1 FROM library_folders WHERE id=? AND user_id=?", (folder_id, user_id)
        ).fetchone()
        if exists:
            raise ValueError("Ten folder jest już dodany")
        conn.execute(
            "INSERT INTO library_folders (id, user_id, path, label, enabled) VALUES (?,?,?,?,1)",
            (folder_id, user_id, str(target), label or target.name),
        )
        row = conn.execute(
            "SELECT * FROM library_folders WHERE id=? AND user_id=?", (folder_id, user_id)
        ).fetchone()
    return {**_folder_row(row), "items": 0}


def users_with_folders() -> List[int]:
    with db() as conn:
        return [r["user_id"] for r in conn.execute(
            "SELECT DISTINCT user_id FROM library_folders WHERE enabled=1"
        ).fetchall()]


def update_folder(user_id: int, folder_id: str, *, label: Optional[str] = None, enabled: Optional[bool] = None) -> None:
    sets, params = [], []
    if label is not None:
        sets.append("label=?"); params.append(label)
    if enabled is not None:
        sets.append("enabled=?"); params.append(1 if enabled else 0)
    if not sets:
        return
    params += [folder_id, user_id]
    with db() as conn:
        conn.execute(f"UPDATE library_folders SET {', '.join(sets)} WHERE id=? AND user_id=?", params)


def remove_folder(user_id: int, folder_id: str) -> int:
    """Forget a folder and everything indexed from it. The files on the NAS are
    untouched — the application only ever held pointers to them."""
    with db() as conn:
        ids = [r["id"] for r in conn.execute(
            "SELECT id FROM library_items WHERE user_id=? AND folder_id=?", (user_id, folder_id)
        ).fetchall()]
        conn.execute("DELETE FROM library_items WHERE user_id=? AND folder_id=?", (user_id, folder_id))
        conn.execute("DELETE FROM library_folders WHERE user_id=? AND id=?", (user_id, folder_id))
    for item_id in ids:
        _drop_thumb(user_id, item_id)
    return len(ids)


# ── metadata ──────────────────────────────────────────────────────────────────

_MONTH_DIR = re.compile(r"^(0?[1-9]|1[0-2])(\s*[-._]\s*.+)?$")
_DAY_DIR = re.compile(r"^(0?[1-9]|[12][0-9]|3[01])(\s*[-._]\s*.+)?$")
_YEAR_DIR = re.compile(r"^(19|20)\d{2}$")
_FILENAME_DATE = re.compile(r"(19|20)(\d{2})[-_.]?(\d{2})[-_.]?(\d{2})")


def date_from_path(rel_parts: Iterable[str], filename: str) -> Optional[str]:
    """`2025/07 - Lipiec/14/DSC01234.jpg` → `2025-07-14`.

    Folders that do not follow the convention simply yield less: a year alone
    gives `YYYY-01-01` only when the filename also carries a date, otherwise
    nothing, and the caller falls back to the file timestamp.
    """
    parts = [p for p in rel_parts if p]
    year = month = day = None
    for i, part in enumerate(parts):
        if _YEAR_DIR.match(part.strip()):
            year = int(part.strip())
            rest = parts[i + 1:]
            if rest and _MONTH_DIR.match(rest[0].strip()):
                month = int(_MONTH_DIR.match(rest[0].strip()).group(1))
                if len(rest) > 1 and _DAY_DIR.match(rest[1].strip()):
                    day = int(_DAY_DIR.match(rest[1].strip()).group(1))
            break

    m = _FILENAME_DATE.search(filename)
    if m:
        fy, fy2, fm, fd = m.group(1), m.group(2), m.group(3), m.group(4)
        try:
            dt = datetime(int(fy + fy2), int(fm), int(fd))
            # Trust the filename only when it agrees with the folder year.
            if year is None or dt.year == year:
                return dt.strftime("%Y-%m-%d")
        except ValueError:
            pass

    if year and month and day:
        try:
            return datetime(year, month, day).strftime("%Y-%m-%d")
        except ValueError:
            return None
    if year and month:
        return f"{year:04d}-{month:02d}-01"
    return None


def _ensure_heif() -> None:
    try:
        import pillow_heif  # type: ignore

        pillow_heif.register_heif_opener()
    except Exception:
        pass


_heif_ready = False


def _dms_to_deg(value, ref) -> Optional[float]:
    try:
        d, m, s = (float(x) for x in value)
    except (TypeError, ValueError):
        return None
    deg = d + m / 60 + s / 3600
    if str(ref).upper() in ("S", "W"):
        deg = -deg
    return round(deg, 7)


def read_photo_meta(path: Path) -> Dict[str, Any]:
    """EXIF date, GPS and pixel size. Any failure degrades to an empty dict —
    an unreadable frame must not stop a scan of twenty thousand files."""
    global _heif_ready
    if not _heif_ready:
        _ensure_heif()
        _heif_ready = True

    meta: Dict[str, Any] = {}
    try:
        from PIL import Image

        with Image.open(path) as img:
            meta["width"], meta["height"] = img.size
            exif = img.getexif()
            if exif:
                raw = exif.get(36867) or exif.get(36868) or exif.get(306)  # DateTimeOriginal/Digitized/DateTime
                if raw:
                    text = str(raw).strip().replace("/", ":")
                    for fmt in ("%Y:%m:%d %H:%M:%S", "%Y-%m-%d %H:%M:%S", "%Y:%m:%d"):
                        try:
                            meta["taken_at"] = datetime.strptime(text[:19], fmt).strftime("%Y-%m-%dT%H:%M:%S")
                            break
                        except ValueError:
                            continue
                try:
                    gps = exif.get_ifd(0x8825)
                except Exception:
                    gps = None
                if gps:
                    lat = _dms_to_deg(gps.get(2), gps.get(1))
                    lon = _dms_to_deg(gps.get(4), gps.get(3))
                    if lat is not None and lon is not None and (lat or lon):
                        meta["lat"], meta["lon"] = lat, lon
    except Exception:
        return meta
    return meta


# ── scanning ──────────────────────────────────────────────────────────────────

_scan_lock = threading.Lock()
_scan_state: Dict[int, Dict[str, Any]] = {}


def scan_state(user_id: int) -> Dict[str, Any]:
    with _scan_lock:
        return dict(_scan_state.get(user_id) or {"running": False})


def _set_state(user_id: int, **fields) -> None:
    with _scan_lock:
        state = _scan_state.setdefault(user_id, {})
        state.update(fields)


def item_id_for(user_id: int, path: Path) -> str:
    return hashlib.sha1(f"{user_id}:{path.as_posix()}".encode("utf-8")).hexdigest()[:20]


def _walk_media(root: Path) -> Iterable[Tuple[Path, os.stat_result]]:
    for dirpath, dirnames, filenames in os.walk(root, followlinks=False):
        dirnames[:] = [d for d in dirnames if d not in _SKIP_DIRS and not d.startswith(".")]
        for name in filenames:
            if name.startswith("."):
                continue
            ext = Path(name).suffix.lower()
            if ext not in PHOTO_EXTS and ext not in VIDEO_EXTS and ext not in RAW_EXTS:
                continue
            full = Path(dirpath) / name
            try:
                st = full.stat()
            except OSError:
                continue
            yield full, st


def start_scan(user_id: int, folder_ids: Optional[List[str]] = None, full: bool = False) -> Dict[str, Any]:
    """Kick off a background scan. One per user at a time — a second request
    while a scan runs just returns the live progress."""
    with _scan_lock:
        current = _scan_state.get(user_id)
        if current and current.get("running"):
            return dict(current)
        _scan_state[user_id] = {
            "running": True, "startedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "finishedAt": None, "total": 0, "done": 0, "added": 0, "updated": 0,
            "removed": 0, "skippedRaw": 0, "error": None, "folder": None,
        }
    thread = threading.Thread(target=_run_scan, args=(user_id, folder_ids, full), daemon=True)
    thread.start()
    return scan_state(user_id)


def _run_scan(user_id: int, folder_ids: Optional[List[str]], full: bool) -> None:
    try:
        with db() as conn:
            rows = conn.execute(
                "SELECT * FROM library_folders WHERE user_id=? AND enabled=1", (user_id,)
            ).fetchall()
        folders = [r for r in rows if not folder_ids or r["id"] in folder_ids]
        if not folders:
            _set_state(user_id, running=False, finishedAt=datetime.now(timezone.utc).isoformat(timespec="seconds"))
            return

        added = updated = removed = skipped_raw = done = total = 0
        for folder in folders:
            root = Path(folder["path"])
            _set_state(user_id, folder=folder["label"] or root.name)
            if not root.is_dir():
                continue

            with db() as conn:
                known = {
                    r["id"]: (r["size"], r["mtime"])
                    for r in conn.execute(
                        "SELECT id, size, mtime FROM library_items WHERE user_id=? AND folder_id=?",
                        (user_id, folder["id"]),
                    ).fetchall()
                }

            files = list(_walk_media(root))
            total += len(files)
            _set_state(user_id, total=max(1, total))
            seen: set[str] = set()

            batch: List[tuple] = []
            for path, st in files:
                done += 1
                if done % 25 == 0:
                    _set_state(user_id, done=done, added=added, updated=updated)

                ext = path.suffix.lower()
                if ext in RAW_EXTS:
                    skipped_raw += 1
                    continue

                item_id = item_id_for(user_id, path)
                seen.add(item_id)
                prior = known.get(item_id)
                if prior and not full and prior[0] == st.st_size and abs(prior[1] - st.st_mtime) < 1:
                    continue

                rel = path.relative_to(root)
                rel_parts = list(rel.parts[:-1])
                media_type = "video" if ext in VIDEO_EXTS else "photo"
                meta = read_photo_meta(path) if media_type == "photo" else {}

                taken_at = meta.get("taken_at")
                date_source = "exif" if taken_at else None
                if not taken_at:
                    from_path = date_from_path(rel_parts, path.name)
                    if from_path:
                        taken_at = f"{from_path}T12:00:00"
                        date_source = "path"
                if not taken_at:
                    taken_at = datetime.fromtimestamp(st.st_mtime).strftime("%Y-%m-%dT%H:%M:%S")
                    date_source = "mtime"

                # The top folder under the root is the camera on this NAS; when a
                # folder is added at camera level there is no such part and the
                # folder's own name is the better answer.
                camera = rel_parts[0] if rel_parts and not _YEAR_DIR.match(rel_parts[0].strip()) else (folder["label"] or root.name)

                batch.append((
                    item_id, user_id, folder["id"], str(path), rel.as_posix(), path.name, media_type,
                    camera, taken_at, date_source, meta.get("lat"), meta.get("lon"),
                    "exif" if meta.get("lat") is not None else None,
                    meta.get("width"), meta.get("height"), st.st_size, st.st_mtime,
                ))
                if prior:
                    updated += 1
                else:
                    added += 1

                if len(batch) >= 200:
                    _flush(batch)
                    batch = []
            if batch:
                _flush(batch)

            # Files that disappeared from the share stop being offered — unless
            # the folder came back completely empty while we knew files in it:
            # that is an unmounted share (an empty mount point), not a purge.
            if not files and known:
                logger.warning("Library folder %s is empty; keeping %d indexed items", root, len(known))
                continue
            gone = [i for i in known if i not in seen]
            if gone:
                with db() as conn:
                    for chunk in (gone[i:i + 400] for i in range(0, len(gone), 400)):
                        conn.execute(
                            f"DELETE FROM library_items WHERE user_id=? AND id IN ({','.join('?' * len(chunk))})",
                            [user_id, *chunk],
                        )
                for item_id in gone:
                    _drop_thumb(user_id, item_id)
                removed += len(gone)

            with db() as conn:
                conn.execute(
                    "UPDATE library_folders SET last_scan_at=? WHERE id=? AND user_id=?",
                    (datetime.now(timezone.utc).isoformat(timespec="seconds"), folder["id"], user_id),
                )

        matched = match_travels(user_id)
        _set_state(
            user_id, running=False, done=done, added=added, updated=updated, removed=removed,
            skippedRaw=skipped_raw, matched=matched, folder=None,
            finishedAt=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        )
    except Exception as exc:  # pragma: no cover - defensive
        logger.exception("Library scan failed")
        _set_state(user_id, running=False, error=str(exc),
                   finishedAt=datetime.now(timezone.utc).isoformat(timespec="seconds"))


def _flush(batch: List[tuple]) -> None:
    """Upsert a batch, preserving everything a human set by hand."""
    with db() as conn:
        conn.executemany(
            """
            INSERT INTO library_items
              (id, user_id, folder_id, path, rel_path, filename, media_type, camera,
               taken_at, date_source, lat, lon, gps_source, width, height, size, mtime, scanned_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, strftime('%Y-%m-%dT%H:%M:%SZ','now'))
            ON CONFLICT(id, user_id) DO UPDATE SET
              folder_id=excluded.folder_id, path=excluded.path, rel_path=excluded.rel_path,
              filename=excluded.filename, media_type=excluded.media_type, camera=excluded.camera,
              taken_at=excluded.taken_at, date_source=excluded.date_source,
              width=excluded.width, height=excluded.height, size=excluded.size, mtime=excluded.mtime,
              missing=0, scanned_at=excluded.scanned_at,
              -- coordinates set by hand win over whatever the file says
              lat=CASE WHEN library_items.gps_source='manual' THEN library_items.lat ELSE excluded.lat END,
              lon=CASE WHEN library_items.gps_source='manual' THEN library_items.lon ELSE excluded.lon END,
              gps_source=CASE WHEN library_items.gps_source='manual' THEN 'manual' ELSE excluded.gps_source END
            """,
            batch,
        )


# ── matching to travels ───────────────────────────────────────────────────────

def match_travels(user_id: int) -> int:
    """Attach every item to the travel whose dates contain it.

    This is the whole point of the feature: the frames are already sorted by
    date on the NAS, so the trip they belong to follows from the calendar. A
    link a human changed by hand (`travel_locked`) is never overwritten.
    """
    import json

    with db() as conn:
        travels = []
        for row in conn.execute("SELECT id, data FROM travels WHERE user_id=?", (user_id,)).fetchall():
            try:
                blob = json.loads(row["data"])
            except (TypeError, ValueError):
                continue
            start = (blob.get("startDate") or "")[:10]
            end = (blob.get("endDate") or start)[:10]
            if start:
                travels.append((row["id"], start, end or start))
        travels.sort(key=lambda t: t[1])

        # A hand-made link to a travel that no longer exists is released, so
        # the frame falls back to the calendar instead of pointing nowhere.
        known_ids = [t[0] for t in travels]
        if known_ids:
            conn.execute(
                f"UPDATE library_items SET travel_locked=0 WHERE user_id=? AND travel_locked=1 "
                f"AND (travel_id IS NULL OR travel_id NOT IN ({','.join('?' * len(known_ids))}))",
                [user_id, *known_ids],
            )
        else:
            conn.execute("UPDATE library_items SET travel_locked=0 WHERE user_id=?", (user_id,))

        items = conn.execute(
            "SELECT id, taken_at, travel_id FROM library_items WHERE user_id=? AND travel_locked=0", (user_id,)
        ).fetchall()

        changes = []
        for item in items:
            day = (item["taken_at"] or "")[:10]
            found = None
            if day:
                for tid, start, end in travels:
                    if start <= day <= end:
                        found = tid
                        break
            if found != item["travel_id"]:
                changes.append((found, item["id"], user_id))

        for chunk in (changes[i:i + 400] for i in range(0, len(changes), 400)):
            conn.executemany(
                "UPDATE library_items SET travel_id=? WHERE id=? AND user_id=?", chunk
            )
    return len(changes)


def rematch_quietly(user_id: int) -> None:
    """Re-attach frames after a travel's dates changed. Never fails the save
    that triggered it."""
    try:
        match_travels(user_id)
    except Exception:  # pragma: no cover - defensive
        logger.warning("Library re-match failed", exc_info=True)


# ── thumbnails and serving ────────────────────────────────────────────────────

def thumb_file(user_id: int, item_id: str) -> Path:
    return settings.library_thumbs_path / str(user_id) / item_id[:2] / f"{item_id}.webp"


def _drop_thumb(user_id: int, item_id: str) -> None:
    try:
        thumb_file(user_id, item_id).unlink(missing_ok=True)
    except OSError:
        pass


def ensure_thumb(user_id: int, item: Dict[str, Any]) -> Optional[Path]:
    """Render (once) a small preview of a file that stays on the NAS."""
    if item.get("mediaType") != "photo":
        return None
    target = thumb_file(user_id, item["id"])
    source = Path(item["path"])
    if target.exists():
        try:
            if target.stat().st_mtime >= source.stat().st_mtime:
                return target
        except OSError:
            return target
    if not source.is_file():
        return None

    global _heif_ready
    if not _heif_ready:
        _ensure_heif()
        _heif_ready = True
    try:
        from PIL import Image, ImageOps

        target.parent.mkdir(parents=True, exist_ok=True)
        with Image.open(source) as img:
            img = ImageOps.exif_transpose(img)
            img.thumbnail((_THUMB_SIZE, _THUMB_SIZE), Image.Resampling.LANCZOS)
            if img.mode not in ("RGB", "L"):
                img = img.convert("RGB")
            img.save(target, "WEBP", quality=82, method=5)
        return target
    except Exception:
        logger.debug("Thumbnail failed for %s", source, exc_info=True)
        return None


def media_url(user_id: int, item_id: str, kind: str) -> str:
    """A signed, auth-free URL — `<img>` cannot carry an Authorization header,
    so the signature (see media_security) is what protects the file."""
    return sign_media_url(f"/api/library/media/{user_id}/{item_id}/{kind}") or ""


# ── reading ───────────────────────────────────────────────────────────────────

def _row_to_item(row, user_id: int) -> Dict[str, Any]:
    coords = [row["lat"], row["lon"]] if row["lat"] is not None and row["lon"] is not None else None
    taken = row["taken_at"] or ""
    return {
        "id": f"lib:{row['id']}",
        "libraryId": row["id"],
        "source": "library",
        "filename": row["filename"],
        "relPath": row["rel_path"],
        "folderId": row["folder_id"],
        "mediaType": row["media_type"],
        "camera": row["camera"],
        "date": taken,
        "dateSource": row["date_source"],
        "coordinates": coords,
        "gpsSource": row["gps_source"],
        "location": row["location"],
        "width": row["width"],
        "height": row["height"],
        "size": row["size"],
        "travelId": row["travel_id"],
        "travelLocked": bool(row["travel_locked"]),
        "favorite": bool(row["favorite"]),
        "hidden": bool(row["hidden"]),
        "imagePath": media_url(user_id, row["id"], "full"),
        "thumbnailPath": media_url(user_id, row["id"], "thumb") if row["media_type"] == "photo" else None,
        "tags": [],
    }


def get_item(user_id: int, item_id: str) -> Optional[Dict[str, Any]]:
    raw_id = item_id[4:] if item_id.startswith("lib:") else item_id
    with db() as conn:
        row = conn.execute(
            "SELECT * FROM library_items WHERE id=? AND user_id=?", (raw_id, user_id)
        ).fetchone()
    if not row:
        return None
    item = _row_to_item(row, user_id)
    item["path"] = row["path"]
    return item


def query_items(
    user_id: int,
    *,
    travel_id: Optional[str] = None,
    camera: Optional[str] = None,
    year: Optional[int] = None,
    search: Optional[str] = None,
    media_type: Optional[str] = None,
    gps: Optional[str] = None,
    include_hidden: bool = False,
    order: str = "date_desc",
    limit: Optional[int] = None,
    offset: int = 0,
) -> Tuple[List[Dict[str, Any]], int]:
    where = ["user_id=?"]
    params: List[Any] = [user_id]
    if not include_hidden:
        where.append("hidden=0")
    if travel_id == "none":
        where.append("travel_id IS NULL")
    elif travel_id:
        where.append("travel_id=?"); params.append(travel_id)
    if camera:
        where.append("camera=?"); params.append(camera)
    if year:
        where.append("substr(taken_at,1,4)=?"); params.append(str(year))
    if media_type in ("photo", "video"):
        where.append("media_type=?"); params.append(media_type)
    if gps == "yes":
        where.append("lat IS NOT NULL")
    elif gps == "no":
        where.append("lat IS NULL")
    if search:
        where.append("(lower(filename) LIKE ? OR lower(rel_path) LIKE ? OR lower(COALESCE(location,'')) LIKE ?)")
        needle = f"%{search.lower()}%"
        params += [needle, needle, needle]

    clause = " AND ".join(where)
    order_sql = {
        "date_desc": "taken_at DESC, filename DESC",
        "date_asc": "taken_at ASC, filename ASC",
        "missing_location": "(lat IS NOT NULL), taken_at DESC",
    }.get(order, "taken_at DESC, filename DESC")

    with db() as conn:
        total = conn.execute(f"SELECT COUNT(*) AS n FROM library_items WHERE {clause}", params).fetchone()["n"]
        sql = f"SELECT * FROM library_items WHERE {clause} ORDER BY {order_sql}"
        if limit is not None:
            sql += " LIMIT ? OFFSET ?"
            params = [*params, limit, offset]
        rows = conn.execute(sql, params).fetchall()
    return [_row_to_item(r, user_id) for r in rows], total


def meta(user_id: int) -> Dict[str, Any]:
    with db() as conn:
        base = "FROM library_items WHERE user_id=? AND hidden=0"
        total = conn.execute(f"SELECT COUNT(*) AS n {base}", (user_id,)).fetchone()["n"]
        cameras = [r["camera"] for r in conn.execute(
            f"SELECT camera, COUNT(*) AS n {base} AND camera IS NOT NULL GROUP BY camera ORDER BY camera", (user_id,)
        ).fetchall()]
        years = [r["y"] for r in conn.execute(
            f"SELECT substr(taken_at,1,4) AS y, COUNT(*) AS n {base} AND taken_at <> '' GROUP BY y ORDER BY y DESC",
            (user_id,),
        ).fetchall() if r["y"]]
        with_gps = conn.execute(f"SELECT COUNT(*) AS n {base} AND lat IS NOT NULL", (user_id,)).fetchone()["n"]
        linked = conn.execute(f"SELECT COUNT(*) AS n {base} AND travel_id IS NOT NULL", (user_id,)).fetchone()["n"]
        videos = conn.execute(f"SELECT COUNT(*) AS n {base} AND media_type='video'", (user_id,)).fetchone()["n"]
    return {
        "total": total, "cameras": cameras, "years": years,
        "withGps": with_gps, "withoutGps": total - with_gps,
        "linkedToTravels": linked, "unlinked": total - linked, "videos": videos,
    }


def update_item(user_id: int, item_id: str, patch: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    raw_id = item_id[4:] if item_id.startswith("lib:") else item_id
    sets: List[str] = []
    params: List[Any] = []

    if "coordinates" in patch:
        coords = patch["coordinates"]
        if coords is None:
            sets += ["lat=NULL", "lon=NULL", "gps_source=NULL"]
        else:
            try:
                lat, lon = float(coords[0]), float(coords[1])
            except (TypeError, ValueError, IndexError):
                raise ValueError("Współrzędne muszą być parą [szerokość, długość]")
            if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                raise ValueError("Współrzędne poza zakresem")
            sets += ["lat=?", "lon=?", "gps_source='manual'"]
            params += [lat, lon]
    if "location" in patch:
        sets.append("location=?"); params.append(patch["location"] or None)
    if "travelId" in patch:
        sets += ["travel_id=?", "travel_locked=?"]
        params += [patch["travelId"] or None, 1 if patch["travelId"] else 0]
    if "favorite" in patch:
        sets.append("favorite=?"); params.append(1 if patch["favorite"] else 0)
    if "hidden" in patch:
        sets.append("hidden=?"); params.append(1 if patch["hidden"] else 0)
    if not sets:
        return get_item(user_id, raw_id)

    params += [raw_id, user_id]
    with db() as conn:
        cur = conn.execute(f"UPDATE library_items SET {', '.join(sets)} WHERE id=? AND user_id=?", params)
        if cur.rowcount == 0:
            return None
    return get_item(user_id, raw_id)


def set_coordinates_bulk(user_id: int, item_ids: List[str], coordinates: Optional[List[float]]) -> int:
    raw = [i[4:] if i.startswith("lib:") else i for i in item_ids]
    if not raw:
        return 0
    with db() as conn:
        count = 0
        for chunk in (raw[i:i + 400] for i in range(0, len(raw), 400)):
            marks = ",".join("?" * len(chunk))
            if coordinates is None:
                cur = conn.execute(
                    f"UPDATE library_items SET lat=NULL, lon=NULL, gps_source=NULL WHERE user_id=? AND id IN ({marks})",
                    [user_id, *chunk],
                )
            else:
                cur = conn.execute(
                    f"UPDATE library_items SET lat=?, lon=?, gps_source='manual' WHERE user_id=? AND id IN ({marks})",
                    [float(coordinates[0]), float(coordinates[1]), user_id, *chunk],
                )
            count += cur.rowcount
    return count


def map_pins(user_id: int, travel_ids: Optional[set] = None) -> List[Dict[str, Any]]:
    """Library frames that carry coordinates, in the shape the map expects."""
    with db() as conn:
        rows = conn.execute(
            "SELECT * FROM library_items WHERE user_id=? AND hidden=0 AND lat IS NOT NULL ORDER BY taken_at DESC",
            (user_id,),
        ).fetchall()
    pins = []
    for row in rows:
        if travel_ids is not None and row["travel_id"] not in travel_ids:
            continue
        pins.append({
            "id": f"lib:{row['id']}",
            "coordinates": [row["lat"], row["lon"]],
            "thumbnailPath": media_url(user_id, row["id"], "thumb") if row["media_type"] == "photo" else None,
            "location": row["location"],
            "title": row["filename"],
            "date": row["taken_at"],
            "travelId": row["travel_id"],
            "source": "library",
        })
    return pins


def storage_usage() -> Dict[str, Any]:
    """Only the thumbnail cache lives on the server — originals never move."""
    root = settings.library_thumbs_path
    total = 0
    count = 0
    if root.exists():
        for dirpath, _dirnames, filenames in os.walk(root):
            for name in filenames:
                try:
                    total += (Path(dirpath) / name).stat().st_size
                    count += 1
                except OSError:
                    continue
    return {"thumbnails": count, "bytes": total}


def touch_missing(user_id: int) -> int:
    """Flag rows whose file is gone without deleting them, so a share that is
    temporarily unmounted does not wipe the index."""
    with db() as conn:
        rows = conn.execute("SELECT id, path FROM library_items WHERE user_id=?", (user_id,)).fetchall()
        missing = [r["id"] for r in rows if not Path(r["path"]).is_file()]
        for chunk in (missing[i:i + 400] for i in range(0, len(missing), 400)):
            conn.execute(
                f"UPDATE library_items SET missing=1 WHERE user_id=? AND id IN ({','.join('?' * len(chunk))})",
                [user_id, *chunk],
            )
    return len(missing)


__all__ = [
    "add_folder", "browse", "ensure_thumb", "get_item", "list_folders", "map_pins", "match_travels",
    "media_url", "meta", "query_items", "rematch_quietly", "remove_folder", "roots_status", "scan_state",
    "set_coordinates_bulk", "start_scan", "storage_usage", "thumb_file", "touch_missing",
    "update_folder", "update_item",
]
