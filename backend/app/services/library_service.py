"""Photo library linked from the NAS.

The share is mounted read-only into the container; this module indexes it and
**never copies anything off it** — not the originals and not previews. A
`library_items` row is a pointer to a file on the share plus what was read once:
the date, the camera and the GPS fix when the file carries one. Previews are
rendered on request straight from the file on the NAS and kept only in a small
in-memory cache (and the browser's), never written to the server's disk.

The user only points at folders; the layout is interpreted as it is on this NAS:
`<Aparat>/<RRRR>/<MM - Miesiąc>/<DD>[ opis]/[podfolder]/plik`, e.g.
`DJI Air 3/2024/07 - Lipiec/02/…`, `Sony DSLR a300/2015/01 - Styczeń/31 Studniówka/…`
or `Sony SLT a77II/2019/05 - Maj/12/[Developed]/…`.

**When was it taken.** The capture time is EXIF `DateTimeOriginal` (it lives in
the Exif sub-IFD — the top-level `DateTime` is when Camera Raw/Photoshop wrote
the export, often weeks later, and is only a last resort). A frame without a GPS
fix comes from a camera whose clock is always Polish time; a frame with a GPS
fix in EXIF (phone, drone) keeps the local clock of that place and is converted
to Polish time on scan — so `taken_at` is always Europe/Warsaw wall time; `match_travels`
turns it into wall time at the place (`local_at` / `local_tz`): the zone of the
frame's GPS fix, else of the trip's stay at that moment, else Polish time. The
local day decides the trip and the day of the trip. A file without a capture
time takes the date of its folder (`date_source='folder'`, noon placeholder),
then a date in the filename, then `DateTime`, then the file timestamp — and the
item says which one it was.

Scanning happens only on request and can be cancelled. Items without GPS are
indexed all the same — they simply do not appear on the map until someone gives
them coordinates, which is stored as `gps_source='manual'` and survives rescans.
"""

from __future__ import annotations

import hashlib
import io
import logging
import os
import re
import threading
from collections import OrderedDict
from concurrent.futures import Future, ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

from .. import modules
from ..instance import home_timezone
from ..config import settings
from ..database import db
from . import immich_service as immich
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
    remote = immich.is_remote(row["path"])
    return {
        "id": row["id"],
        "kind": "immich" if remote else "folder",
        "path": row["path"][len(immich.PREFIX):] if remote else row["path"],
        "label": row["label"] or path.name,
        "enabled": bool(row["enabled"]),
        "createdAt": row["created_at"],
        "lastScanAt": row["last_scan_at"],
        "available": remote or path.is_dir(),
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


def purge_orphans(user_id: Optional[int] = None) -> int:
    """Drop index rows whose folder no longer exists (e.g. a folder removed
    while a scan was still writing). Never touches the NAS."""
    with db() as conn:
        if user_id is None:
            cur = conn.execute(
                "DELETE FROM library_items WHERE NOT EXISTS (SELECT 1 FROM library_folders f "
                "WHERE f.id = library_items.folder_id AND f.user_id = library_items.user_id)"
            )
        else:
            cur = conn.execute(
                "DELETE FROM library_items WHERE user_id=? AND folder_id NOT IN "
                "(SELECT id FROM library_folders WHERE user_id=?)",
                (user_id, user_id),
            )
        return cur.rowcount


def _folder_exists(user_id: int, folder_id: str) -> bool:
    with db() as conn:
        return conn.execute(
            "SELECT 1 FROM library_folders WHERE id=? AND user_id=?", (folder_id, user_id)
        ).fetchone() is not None


def remove_folder(user_id: int, folder_id: str) -> int:
    """Forget a folder and everything indexed from it. The files on the NAS are
    untouched — the application only ever held pointers to them. A scan that is
    running is stopped first, so it cannot write the folder's rows back."""
    cancel_scan(user_id)
    with db() as conn:
        ids = [r["id"] for r in conn.execute(
            "SELECT id FROM library_items WHERE user_id=? AND folder_id=?", (user_id, folder_id)
        ).fetchall()]
        conn.execute("DELETE FROM library_items WHERE user_id=? AND folder_id=?", (user_id, folder_id))
        conn.execute("DELETE FROM library_folders WHERE user_id=? AND id=?", (user_id, folder_id))
        conn.execute("DELETE FROM library_remotes WHERE user_id=? AND folder_id=?", (user_id, folder_id))
    for item_id in ids:
        _drop_thumb(user_id, item_id)
    return len(ids)


# ── metadata ──────────────────────────────────────────────────────────────────

# "07 - Lipiec", "7", "07"; a day may carry a description: "31 Studniówka",
# "14 - Kraków". A number followed by another digit ("2024") is not a match.
_MONTH_DIR = re.compile(r"^(0?[1-9]|1[0-2])(?:\D.*)?$")
_DAY_DIR = re.compile(r"^(0?[1-9]|[12][0-9]|3[01])(?:\D.*)?$")
_YEAR_DIR = re.compile(r"^(19|20)\d{2}$")
_FILENAME_DATE = re.compile(r"(19|20)(\d{2})[-_.]?(\d{2})[-_.]?(\d{2})")


def _folder_date(parts: List[str]) -> Tuple[Optional[int], Optional[int], Optional[int]]:
    """Year / month / day from the first `RRRR` folder and the two below it."""
    for i, part in enumerate(parts):
        if _YEAR_DIR.match(part):
            year = int(part)
            month = day = None
            rest = parts[i + 1:]
            if rest and _MONTH_DIR.match(rest[0]):
                month = int(_MONTH_DIR.match(rest[0]).group(1))
                if len(rest) > 1 and _DAY_DIR.match(rest[1]):
                    day = int(_DAY_DIR.match(rest[1]).group(1))
            return year, month, day
    return None, None, None


def date_from_path(rel_parts: Iterable[str], filename: str) -> Tuple[Optional[str], Optional[str]]:
    """`2024/07 - Lipiec/02/DJI_0001.JPG` → `("2024-07-02", "folder")`.

    The folder is the date of the shot. A date in the filename is used only to
    fill in what the folders do not say (no day folder, or no dated folders at
    all) and only when it agrees with them. `(None, None)` when neither knows.
    """
    parts = [p.strip() for p in rel_parts if p and p.strip()]
    year, month, day = _folder_date(parts)

    if year and month and day:
        try:
            return datetime(year, month, day).strftime("%Y-%m-%d"), "folder"
        except ValueError:  # "31" under "02 - Luty"
            day = None

    from_name: Optional[datetime] = None
    m = _FILENAME_DATE.search(filename)
    if m:
        try:
            from_name = datetime(int(m.group(1) + m.group(2)), int(m.group(3)), int(m.group(4)))
        except ValueError:
            from_name = None
    if from_name and (year is None or from_name.year == year) and (month is None or from_name.month == month):
        return from_name.strftime("%Y-%m-%d"), "filename"

    if year and month:
        # no day folder: the month is known, the day is a placeholder the
        # caller may refine from the file when it agrees with the month
        return f"{year:04d}-{month:02d}-01", "month"
    return None, None


def camera_for(rel_parts: List[str], folder_label: str) -> str:
    """The camera a file belongs to.

    Pointed at a camera folder (`…/DJI Air 3`), every file is that camera —
    also the ones in undated side folders like `Ryju`. Pointed at the folder
    holding several cameras (`…/Fotografia`), the camera is the first folder
    *above a year folder* (`Sony A7III/2025/…`).
    """
    parts = [p.strip() for p in rel_parts if p and p.strip()]
    if len(parts) >= 2 and not _YEAR_DIR.match(parts[0]) and _YEAR_DIR.match(parts[1]):
        return parts[0]
    return folder_label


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


def _exif_time(raw) -> Optional[str]:
    if not raw:
        return None
    text = str(raw).strip().replace("/", ":").rstrip("\x00")
    for fmt in ("%Y:%m:%d %H:%M:%S", "%Y-%m-%d %H:%M:%S", "%Y:%m:%d"):
        try:
            dt = datetime.strptime(text[:19], fmt)
        except ValueError:
            continue
        return dt.strftime("%Y-%m-%dT%H:%M:%S") if dt.year > 1970 else None
    return None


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
            # report the size as displayed: frames shot in portrait are stored
            # landscape with an EXIF rotation (orientation 5–8 swaps the axes)
            if exif and exif.get(274) in (5, 6, 7, 8):
                meta["width"], meta["height"] = meta["height"], meta["width"]
            if exif:
                # DateTimeOriginal / DateTimeDigitized sit in the Exif sub-IFD;
                # the top-level DateTime (306) is when the file was last written
                # (an export from Camera Raw), not when the shutter fired.
                try:
                    sub = exif.get_ifd(0x8769) or {}
                except Exception:
                    sub = {}
                original = _exif_time(sub.get(36867) or sub.get(36868) or exif.get(36867) or exif.get(36868))
                if original:
                    meta["taken_at"] = original
                modified = _exif_time(exif.get(306))
                if modified:
                    meta["modified_at"] = modified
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


_ISO6709 = re.compile(r"([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)")


def read_video_meta(path: Path) -> Dict[str, Any]:
    """Recording time, GPS, size (as displayed) and length of a video, from its
    container. `creation_time` is UTC (QuickTime/MP4), turned into Polish wall
    time like every `taken_at`. Any failure degrades to an empty dict."""
    meta: Dict[str, Any] = {}
    try:
        import av
    except ImportError:
        return meta
    try:
        with av.open(str(path), metadata_errors="ignore") as box:
            tags = {str(k).lower(): str(v) for k, v in (box.metadata or {}).items()}
            if box.duration:
                meta["duration"] = round(box.duration / 1_000_000, 1)
            if box.streams.video:
                vs = box.streams.video[0]
                tags = {**{str(k).lower(): str(v) for k, v in (vs.metadata or {}).items()}, **tags}
                w, h = vs.codec_context.width, vs.codec_context.height
                rotate = abs(_video_rotation(vs, _first_key_frame(box, vs))) % 180
                if w and h:
                    meta["width"], meta["height"] = (h, w) if rotate == 90 else (w, h)
                if not meta.get("duration") and vs.duration and vs.time_base:
                    meta["duration"] = round(float(vs.duration * vs.time_base), 1)
    except Exception:
        return meta
    raw = tags.get("creation_time") or tags.get("com.apple.quicktime.creationdate") or tags.get("date")
    if raw:
        try:
            from zoneinfo import ZoneInfo
            moment = datetime.fromisoformat(raw.strip().replace("Z", "+00:00"))
            if moment.tzinfo is None:
                moment = moment.replace(tzinfo=timezone.utc)
            if moment.year >= 1990:  # unset clocks write 1904 / 1970
                meta["taken_at"] = moment.astimezone(ZoneInfo(home_timezone())).strftime("%Y-%m-%dT%H:%M:%S")
        except (ValueError, TypeError):
            pass
    spot = tags.get("com.apple.quicktime.location.iso6709") or tags.get("location") or tags.get("location-eng")
    m = _ISO6709.match(spot.strip()) if spot else None
    if m:
        lat, lon = float(m.group(1)), float(m.group(2))
        if (lat or lon) and abs(lat) <= 90 and abs(lon) <= 180:
            meta["lat"], meta["lon"] = lat, lon
    return meta


def _video_rotation(stream, frame=None) -> int:
    """Display rotation in degrees counter-clockwise (what PIL's rotate takes):
    the display matrix of a decoded frame, else the old `rotate` tag (clockwise)."""
    turn = int(getattr(frame, "rotation", 0) or 0) if frame is not None else 0
    if turn:
        return turn
    try:
        tag = (stream.metadata or {}).get("rotate")
        return -int(float(tag)) if tag else 0
    except (TypeError, ValueError):
        return 0


def _first_key_frame(box, stream, at: float = 0):
    stream.codec_context.skip_frame = "NONKEY"  # key frames only: a seek reads little
    if at and stream.time_base:
        try:
            box.seek(int(at / stream.time_base), stream=stream, backward=True, any_frame=False)
        except Exception:
            pass
    return next(box.decode(stream), None)


def _video_frame(source: Path, edge: int):
    """A frame from about a tenth into the video (past a black fade-in),
    upright and at most `edge` px on its long side."""
    import av
    from PIL import Image

    with av.open(str(source), metadata_errors="ignore") as box:
        vs = box.streams.video[0]
        length = (box.duration or 0) / 1_000_000
        frame = _first_key_frame(box, vs, min(1.0, length * 0.1) if length else 0)
        if frame is None:
            raise FileNotFoundError(str(source))
        turn = _video_rotation(vs, frame)
        img = frame.to_image()
    if turn:
        img = img.rotate(turn, expand=True)
    if max(img.size) > edge:
        img.thumbnail((edge, edge), Image.Resampling.LANCZOS)
    return img


# ── scanning ──────────────────────────────────────────────────────────────────

_scan_lock = threading.Lock()
_scan_state: Dict[int, Dict[str, Any]] = {}


# Bump when the indexing rules change: rows from an older revision are re-read
# on the next scan even if the file itself did not change.
INDEX_REV = 5  # 3: width/height corrected for EXIF rotation; 4: DateTimeOriginal from the Exif sub-IFD wins; 5: GPS frames keep local time in EXIF
# videos count on their own, so a change for them does not re-read every photo
VIDEO_REV = 101  # 101: recording time, GPS, size and length from the container


def cancel_scan(user_id: int) -> Dict[str, Any]:
    """Ask a running scan to stop. It finishes the file in hand, keeps what it
    already indexed (nothing is removed by an interrupted pass) and reports
    `cancelled`."""
    with _scan_lock:
        state = _scan_state.get(user_id)
        if state and state.get("running"):
            state["cancelRequested"] = True
        return dict(state or {"running": False})


def _cancelled(user_id: int) -> bool:
    with _scan_lock:
        return bool((_scan_state.get(user_id) or {}).get("cancelRequested"))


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
            "cancelRequested": False, "cancelled": False, "phase": "listing",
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
        # Immich last: what the folders already show is not added a second time.
        folders.sort(key=lambda r: immich.is_remote(r["path"]))
        if not folders:
            _set_state(user_id, running=False, finishedAt=datetime.now(timezone.utc).isoformat(timespec="seconds"))
            return

        added = updated = removed = skipped_raw = done = total = 0
        cancelled = False
        for folder in folders:
            if _cancelled(user_id):
                cancelled = True
                break
            root = Path(folder["path"])
            _set_state(user_id, folder=folder["label"] or root.name)
            if immich.is_remote(folder["path"]):
                a, u, r = _scan_immich(user_id, folder)
                added += a
                updated += u
                removed += r
                continue
            if not root.is_dir():
                continue

            with db() as conn:
                known = {
                    r["id"]: (r["size"], r["mtime"], r["index_rev"])
                    for r in conn.execute(
                        "SELECT id, size, mtime, index_rev FROM library_items WHERE user_id=? AND folder_id=?",
                        (user_id, folder["id"]),
                    ).fetchall()
                }

            # Listing a big share over SMB takes a while on its own — show it
            # growing and let it be cancelled too.
            _set_state(user_id, phase="listing")
            files = []
            for entry in _walk_media(root):
                files.append(entry)
                if len(files) % 500 == 0:
                    _set_state(user_id, total=total + len(files))
                    if _cancelled(user_id):
                        break
            if _cancelled(user_id):
                cancelled = True
                break
            total += len(files)
            _set_state(user_id, total=max(1, total), phase="reading")
            seen: set[str] = set()

            batch: List[tuple] = []
            for path, st in files:
                done += 1
                if done % 25 == 0:
                    _set_state(user_id, done=done, added=added, updated=updated)
                    if _cancelled(user_id):
                        cancelled = True
                        break

                ext = path.suffix.lower()
                if ext in RAW_EXTS:
                    skipped_raw += 1
                    continue

                item_id = item_id_for(user_id, path)
                seen.add(item_id)
                prior = known.get(item_id)
                media_type = "video" if ext in VIDEO_EXTS else "photo"
                rev = INDEX_REV if media_type == "photo" else VIDEO_REV
                if (prior and not full and prior[0] == st.st_size and abs(prior[1] - st.st_mtime) < 1
                        and prior[2] == rev):
                    continue

                rel = path.relative_to(root)
                rel_parts = list(rel.parts[:-1])
                meta = read_photo_meta(path) if media_type == "photo" else read_video_meta(path)

                # The capture time (EXIF DateTimeOriginal, Polish time) wins: the
                # day on the NAS is only a fallback for files that lost it. The
                # place's own day is worked out later by match_travels.
                day, date_source = date_from_path(rel_parts, path.name)
                exif_at = meta.get("taken_at")
                if exif_at and media_type == "photo" and meta.get("lat") is not None and meta.get("lon") is not None:
                    # a device that knows where it is (phone, drone) also keeps
                    # the local clock: its EXIF time is wall time at the fix
                    exif_at = local_to_polish(exif_at, meta["lat"], meta["lon"])
                if exif_at:
                    taken_at, date_source = exif_at, "exif"
                elif day:
                    taken_at = f"{day}T12:00:00"
                elif meta.get("modified_at"):
                    taken_at, date_source = meta["modified_at"], "modified"
                else:
                    taken_at = datetime.fromtimestamp(st.st_mtime).strftime("%Y-%m-%dT%H:%M:%S")
                    date_source = "mtime"

                camera = camera_for(rel_parts, folder["label"] or root.name)

                batch.append((
                    item_id, user_id, folder["id"], str(path), rel.as_posix(), path.name, media_type,
                    camera, taken_at, date_source, meta.get("lat"), meta.get("lon"),
                    "exif" if meta.get("lat") is not None else None,
                    meta.get("width"), meta.get("height"), st.st_size, st.st_mtime, rev, meta.get("duration"),
                ))
                if prior:
                    updated += 1
                else:
                    added += 1

                if len(batch) >= 200:
                    if not _folder_exists(user_id, folder["id"]):
                        batch = []
                        break  # the folder was removed while being scanned
                    _flush(batch)
                    batch = []
            if batch and _folder_exists(user_id, folder["id"]):
                _flush(batch)
            if cancelled:
                # an interrupted pass has not seen every file — treating the
                # unseen ones as deleted would wipe half the index
                break

            # Files that disappeared from the share stop being offered — unless
            # the folder came back completely empty while we knew files in it:
            # that is an unmounted share (an empty mount point), not a purge.
            if not files and known:
                logger.warning("Library folder %s is empty; keeping %d indexed items", root, len(known))
                continue
            removed += _finish_folder(user_id, folder["id"], [i for i in known if i not in seen])

        purge_orphans(user_id)
        matched = match_travels(user_id)
        _set_state(
            user_id, running=False, done=done, added=added, updated=updated, removed=removed,
            skippedRaw=skipped_raw, matched=matched, folder=None, cancelled=cancelled,
            cancelRequested=False, phase=None,
            finishedAt=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        )
    except Exception as exc:  # pragma: no cover - defensive
        logger.exception("Library scan failed")
        _set_state(user_id, running=False, error=str(exc),
                   finishedAt=datetime.now(timezone.utc).isoformat(timespec="seconds"))


def _finish_folder(user_id: int, folder_id: str, gone: List[str]) -> int:
    with db() as conn:
        for chunk in (gone[i:i + 400] for i in range(0, len(gone), 400)):
            conn.execute(
                f"DELETE FROM library_items WHERE user_id=? AND id IN ({','.join('?' * len(chunk))})",
                [user_id, *chunk],
            )
        conn.execute(
            "UPDATE library_folders SET last_scan_at=? WHERE id=? AND user_id=?",
            (datetime.now(timezone.utc).isoformat(timespec="seconds"), folder_id, user_id),
        )
    for item_id in gone:
        _drop_thumb(user_id, item_id)
    return len(gone)


def _scan_immich(user_id: int, folder) -> Tuple[int, int, int]:
    def progress(count: int) -> bool:
        _set_state(user_id, phase="listing", total=count)
        return _cancelled(user_id)

    with db() as conn:
        known = {r["id"]: r["mtime"] for r in conn.execute(
            "SELECT id, mtime FROM library_items WHERE user_id=? AND folder_id=?", (user_id, folder["id"])
        ).fetchall()}
    try:
        found = immich.assets(user_id, folder["id"], progress)
    except immich.ImmichError as exc:
        _set_state(user_id, error=f"{folder['label']}: {exc}")
        return 0, 0, 0
    if _cancelled(user_id) or not _folder_exists(user_id, folder["id"]):
        return 0, 0, 0
    rows = {hashlib.sha1(f"{user_id}:{r[0]}".encode()).hexdigest()[:20]: r for r in found}
    changed = [(item_id, user_id, folder["id"], *r) for item_id, r in rows.items() if known.get(item_id) != r[13]]
    _flush(changed)
    removed = _finish_folder(user_id, folder["id"], [i for i in known if i not in rows])
    new = sum(1 for r in changed if r[0] not in known)
    return new, len(changed) - new, removed


def _flush(batch: List[tuple]) -> None:
    """Upsert a batch, preserving everything a human set by hand."""
    with db() as conn:
        conn.executemany(
            """
            INSERT INTO library_items
              (id, user_id, folder_id, path, rel_path, filename, media_type, camera,
               taken_at, date_source, lat, lon, gps_source, width, height, size, mtime, index_rev, duration, scanned_at)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, strftime('%Y-%m-%dT%H:%M:%SZ','now'))
            ON CONFLICT(id, user_id) DO UPDATE SET
              folder_id=excluded.folder_id, path=excluded.path, rel_path=excluded.rel_path,
              filename=excluded.filename, media_type=excluded.media_type, camera=excluded.camera,
              taken_at=excluded.taken_at, date_source=excluded.date_source,
              width=excluded.width, height=excluded.height, size=excluded.size, mtime=excluded.mtime,
              index_rev=excluded.index_rev, duration=excluded.duration, missing=0, scanned_at=excluded.scanned_at,
              -- coordinates set by hand win over whatever the file says
              lat=CASE WHEN library_items.gps_source='manual' THEN library_items.lat ELSE excluded.lat END,
              lon=CASE WHEN library_items.gps_source='manual' THEN library_items.lon ELSE excluded.lon END,
              gps_source=CASE WHEN library_items.gps_source='manual' THEN 'manual' ELSE excluded.gps_source END
            """,
            batch,
        )


# ── schedule ──────────────────────────────────────────────────────────────────

SCHEDULES = ("manual", "daily", "weekly")
_IMMICH_EVERY = 6 * 3600
_attempts: Dict[str, float] = {}


def get_schedule(user_id: int) -> str:
    with db() as conn:
        row = conn.execute("SELECT schedule FROM library_prefs WHERE user_id=?", (user_id,)).fetchone()
    return row["schedule"] if row else "manual"


def set_schedule(user_id: int, schedule: str) -> None:
    if schedule not in SCHEDULES:
        raise ValueError("Nieznany harmonogram")
    with db() as conn:
        conn.execute("INSERT OR REPLACE INTO library_prefs (user_id, schedule) VALUES (?,?)", (user_id, schedule))


def _due(now: datetime) -> Dict[int, List[str]]:
    """Immich every few hours; folders at night, when nobody minds a busy disk."""
    with db() as conn:
        rows = conn.execute(
            "SELECT f.id, f.user_id, f.path, f.last_scan_at, p.schedule FROM library_folders f "
            "LEFT JOIN library_prefs p ON p.user_id=f.user_id WHERE f.enabled=1"
        ).fetchall()
    out: Dict[int, List[str]] = {}
    for r in rows:
        last = datetime.fromisoformat(r["last_scan_at"]).timestamp() if r["last_scan_at"] else 0.0
        # a folder that could not be read keeps its old date; do not knock every few minutes
        key = f"{r['user_id']}:{r['id']}"
        age = now.timestamp() - max(last, _attempts.get(key, 0.0))
        if immich.is_remote(r["path"]):
            due = age >= _IMMICH_EVERY
        else:
            days = {"daily": 1, "weekly": 7}.get(r["schedule"] or "manual")
            due = days is not None and now.hour == 3 and age >= days * 86400 - 7200
        if due:
            _attempts[key] = now.timestamp()
            out.setdefault(r["user_id"], []).append(r["id"])
    return out


async def loop() -> None:
    import asyncio
    from zoneinfo import ZoneInfo

    await asyncio.sleep(180)
    while True:
        try:
            if modules.is_active("library"):
                for user_id, folder_ids in _due(datetime.now(ZoneInfo(home_timezone()))).items():
                    start_scan(user_id, folder_ids)
        except Exception as exc:
            logger.warning("Library schedule: %s", exc)
        await asyncio.sleep(600)


# ── matching to travels ───────────────────────────────────────────────────────

def local_to_polish(wall: str, lat: float, lon: float) -> str:
    """EXIF wall time of a frame with a GPS fix (local at the fix) as Polish
    wall time — what `taken_at` holds for every item. Unknown zone: unchanged."""
    from zoneinfo import ZoneInfo
    from .derived_fields import _tz_for
    z = _zone_or_none(_tz_for([lat, lon]))
    if not z:
        return wall
    try:
        moment = datetime.strptime(wall[:19], "%Y-%m-%dT%H:%M:%S").replace(tzinfo=z)
    except ValueError:
        return wall
    return moment.astimezone(ZoneInfo(home_timezone())).strftime("%Y-%m-%dT%H:%M:%S")


DAY_ONLY_SOURCES = ("folder", "month", "filename", "path", "mtime")


def camera_time_at_place(user_id: int, travel_id: Optional[str], date: str, time: str,
                         coordinates: Any = None, offset: Optional[str] = None) -> Dict[str, Any]:
    """Wall time at the place for a frame uploaded with the camera's EXIF clock —
    the same rule as NAS frames: with a GPS fix the clock is already local; a
    camera without GPS keeps Polish time (its EXIF offset, when written, is the
    Polish one) and is moved to the zone of the trip's stay at that moment.
    Returns {"date", "time", "timezone", "clockZone", "datePl"?} — unchanged when unknown."""
    import json
    from zoneinfo import ZoneInfo
    from .derived_fields import _as_coord, _tz_for

    out: Dict[str, Any] = {"date": date, "time": time}
    if not date or len(date) < 10 or not time or len(time) < 5:
        return out
    wall = f"{date[:10]}T{time[:5]}:00"
    coord = _as_coord(coordinates)
    if coord:
        tz = _tz_for(coord)
        if tz:
            out.update({"timezone": tz, "clockZone": tz})
        return out
    home = ZoneInfo(home_timezone())
    try:
        moment = datetime.strptime(wall, "%Y-%m-%dT%H:%M:%S").replace(tzinfo=home)
    except ValueError:
        return out
    if offset:
        own = moment.strftime("%z")
        if own and offset.replace(":", "") != own:
            return out  # the camera was set to another zone: its clock is local already
    stays: List[Tuple[datetime, str]] = []
    if travel_id:
        with db() as conn:
            row = conn.execute("SELECT data FROM travels WHERE id=? AND user_id=?", (travel_id, user_id)).fetchone()
        if row:
            try:
                stays = _travel_zones(json.loads(row["data"]))
            except (TypeError, ValueError):
                stays = []
    tz = _zone_at(stays, moment.astimezone(timezone.utc)) if stays else home_timezone()
    local = _local(moment, tz)
    # clockZone: the zone `date` + `time` are written in (photo_time.clock_zone)
    out.update({"date": local[:10], "time": local[11:16], "timezone": tz, "clockZone": tz})
    if local[:16] != wall[:16]:
        out["datePl"] = wall
    return out

def _zone_or_none(name: Optional[str]):
    from zoneinfo import ZoneInfo
    try:
        return ZoneInfo(name) if name else None
    except Exception:
        return None


def _travel_zones(blob: Dict[str, Any]) -> List[Tuple[datetime, str]]:
    """[(check-in as UTC, zone)] of a trip's stays, in check-in order."""
    from .derived_fields import _as_coord, _tz_for

    out: List[Tuple[datetime, str]] = []
    for acc in blob.get("accommodation") or []:
        if not isinstance(acc, dict):
            continue
        c = _as_coord(acc.get("coordinates"))
        tz = acc.get("timezone") or (_tz_for(c) if c else None)
        z = _zone_or_none(tz)
        raw = str(acc.get("checkIn") or "").strip().replace(" ", "T")
        if not z or len(raw) < 10:
            continue
        if len(raw) < 16:
            raw = raw[:10] + "T15:00"  # date-only check-in: the usual afternoon
        try:
            cin = datetime.strptime(raw[:16], "%Y-%m-%dT%H:%M")
        except ValueError:
            continue
        out.append((cin.replace(tzinfo=z).astimezone(timezone.utc), tz))
    out.sort(key=lambda t: t[0])
    return out


def _zone_at(stays: List[Tuple[datetime, str]], moment: datetime) -> str:
    """Zone of the stay the trip was at in `moment` (UTC)."""
    if not stays:
        return home_timezone()
    from datetime import timedelta
    if moment < stays[0][0]:
        # the travel day to the first stay already counts as being there;
        # earlier than that the camera is still at home
        return stays[0][1] if moment >= stays[0][0] - timedelta(hours=24) else home_timezone()
    zone = stays[0][1]
    for cin, tz in stays:
        if cin <= moment:
            zone = tz
        else:
            break
    return zone


def _local(moment: datetime, tz: str) -> str:
    z = _zone_or_none(tz)
    return moment.astimezone(z).strftime("%Y-%m-%dT%H:%M:%S") if z else moment.strftime("%Y-%m-%dT%H:%M:%S")


def match_travels(user_id: int, item_ids: Optional[List[str]] = None) -> int:
    """Attach every item (or only ``item_ids``, after a change to those frames) to the travel whose dates contain it — by the day at
    the place, not the camera's Polish day — and store that local wall time.

    A frame shot at 00:07 on the 23rd Polish time in Toronto belongs to the
    22nd there. The zone comes from the frame's GPS fix, else from the trip's
    stay at that moment, else it stays Polish time. Frames that only know
    their day (folder date) keep it. A link a human changed by hand
    (`travel_locked`) is never overwritten, but its local time follows it.
    """
    import json
    from zoneinfo import ZoneInfo
    from .derived_fields import _tz_for

    warsaw = ZoneInfo(home_timezone())
    with db() as conn:
        travels = []
        zones: Dict[str, List[Tuple[datetime, str]]] = {}
        for row in conn.execute("SELECT id, data FROM travels WHERE user_id=?", (user_id,)).fetchall():
            try:
                blob = json.loads(row["data"])
            except (TypeError, ValueError):
                continue
            start = (blob.get("startDate") or "")[:10]
            end = (blob.get("endDate") or start)[:10]
            if start:
                travels.append((row["id"], start, end or start))
                zones[row["id"]] = _travel_zones(blob)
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

        cols = "SELECT id, taken_at, date_source, lat, lon, travel_id, travel_locked, local_at, local_tz FROM library_items"
        if item_ids is None:
            items = conn.execute(f"{cols} WHERE user_id=?", (user_id,)).fetchall()
        else:
            raw = [i[4:] if i.startswith("lib:") else i for i in item_ids]
            items = []
            for chunk in (raw[i:i + 400] for i in range(0, len(raw), 400)):
                items += conn.execute(
                    f"{cols} WHERE user_id=? AND id IN ({','.join('?' * len(chunk))})", [user_id, *chunk]
                ).fetchall()

        gps_zone_cache: Dict[Tuple[float, float], Optional[str]] = {}
        changed = 0
        updates = []
        for item in items:
            taken = item["taken_at"] or ""
            timed = len(taken) >= 16 and (item["date_source"] or "") not in DAY_ONLY_SOURCES
            moment = None
            if timed:
                try:
                    moment = datetime.strptime(taken[:19], "%Y-%m-%dT%H:%M:%S").replace(tzinfo=warsaw)
                except ValueError:
                    moment = None
            gps_tz = None
            if moment is not None and item["lat"] is not None and item["lon"] is not None:
                key = (round(item["lat"], 3), round(item["lon"], 3))
                if key not in gps_zone_cache:
                    gps_zone_cache[key] = _tz_for([item["lat"], item["lon"]])
                gps_tz = gps_zone_cache[key]

            def place(travel_id: Optional[str]) -> Tuple[str, Optional[str]]:
                if moment is None:
                    return taken, None
                tz = gps_tz or (_zone_at(zones.get(travel_id) or [], moment) if travel_id else home_timezone())
                return _local(moment, tz), tz

            found = item["travel_id"]
            if item["travel_locked"]:
                local_at, local_tz = place(found)
            else:
                found = None
                if moment is None:
                    local_at, local_tz = taken, None
                elif gps_tz:
                    local_at, local_tz = _local(moment, gps_tz), gps_tz
                else:
                    local_at, local_tz = taken, home_timezone()  # outside any trip: at home
                for tid, start, end in travels:
                    at, tz = place(tid)
                    if at and start <= at[:10] <= end:
                        found, local_at, local_tz = tid, at, tz
                        break
                if found != item["travel_id"]:
                    changed += 1
            if (found, local_at, local_tz) != (item["travel_id"], item["local_at"], item["local_tz"]):
                updates.append((found, local_at or None, local_tz, item["id"], user_id))

        for chunk in (updates[i:i + 400] for i in range(0, len(updates), 400)):
            conn.executemany(
                "UPDATE library_items SET travel_id=?, local_at=?, local_tz=? WHERE id=? AND user_id=?", chunk
            )
    return changed


def rematch_quietly(user_id: int, item_ids: Optional[List[str]] = None) -> None:
    """Re-attach frames after a travel's dates changed (or only ``item_ids``
    after a change to those frames). Never fails the save that triggered it."""
    try:
        match_travels(user_id, item_ids)
    except Exception:  # pragma: no cover - defensive
        logger.warning("Library re-match failed", exc_info=True)


# ── thumbnails and serving ────────────────────────────────────────────────────

# ── previews ──────────────────────────────────────────────────────────────────
#
# The NAS is a small two-bay box (WD My Cloud EX2): a slow CPU, spinning disks
# that go to sleep, SMB over gigabit at best. Everything that reads the share
# therefore runs on two tiny dedicated thread pools — never on the shared
# FastAPI threadpool, where a gallery asking for sixty previews at once used to
# take every worker and stall the whole application (travel data included)
# behind the NAS. A job whose caller already gave up is dropped unread.
#
# Previews live only in memory (and in the browser, which is told to keep
# them): nothing derived from the NAS is written to the server's disk.

NAS_TIMEOUT = 25.0  # seconds a request waits for the share before giving up
_VIEW_SIZE = 2560   # the viewer's screen rendition (long edge)
_thumb_pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="nas-thumb")
# the viewer's screen rendition and file metadata — interactive, so they never
# queue behind a gallery full of tiles
_view_pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="nas-view")

_CACHE_LIMITS = {"thumb": 48 * 1024 * 1024, "view": 64 * 1024 * 1024}
_caches: Dict[str, "OrderedDict[str, Tuple[str, bytes]]"] = {"thumb": OrderedDict(), "view": OrderedDict()}
_cache_bytes = {"thumb": 0, "view": 0}
_cache_lock = threading.Lock()
_inflight: Dict[str, Future] = {}
_inflight_lock = threading.Lock()

_TRANSPOSE = {2: "FLIP_LEFT_RIGHT", 3: "ROTATE_180", 4: "FLIP_TOP_BOTTOM", 5: "TRANSPOSE",
              6: "ROTATE_270", 7: "TRANSVERSE", 8: "ROTATE_90"}


class NasUnavailable(Exception):
    """The share did not answer in time (asleep, unmounted or overloaded)."""


async def run_on_nas(fn, *args, interactive: bool = False):
    """Run a blocking read of the share on a dedicated pool and await it with a
    timeout (NasUnavailable). The shared threadpool is never touched."""
    import asyncio
    import time as _time

    queued = _time.monotonic()

    def job():
        # the caller already gave up — do not spend the NAS on it
        if _time.monotonic() - queued > NAS_TIMEOUT:
            raise NasUnavailable()
        return fn(*args)

    loop = asyncio.get_running_loop()
    pool = _view_pool if interactive else _thumb_pool
    try:
        return await asyncio.wait_for(loop.run_in_executor(pool, job), NAS_TIMEOUT)
    except asyncio.TimeoutError:
        raise NasUnavailable()


def _drop_thumb(user_id: int, item_id: str) -> None:
    with _cache_lock:
        for kind, cache in _caches.items():
            hit = cache.pop(f"{user_id}:{item_id}", None)
            if hit:
                _cache_bytes[kind] -= len(hit[1])
    _disk_drop(user_id, item_id)


def _cache_get(kind: str, key: str, etag: str) -> Optional[bytes]:
    with _cache_lock:
        hit = _caches[kind].get(key)
        if hit and hit[0] == etag:
            _caches[kind].move_to_end(key)
            return hit[1]
    return None


def _cache_put(kind: str, key: str, etag: str, data: bytes) -> None:
    with _cache_lock:
        cache = _caches[kind]
        old = cache.pop(key, None)
        if old:
            _cache_bytes[kind] -= len(old[1])
        cache[key] = (etag, data)
        _cache_bytes[kind] += len(data)
        while _cache_bytes[kind] > _CACHE_LIMITS[kind] and len(cache) > 1:
            _, (_, dropped) = cache.popitem(last=False)
            _cache_bytes[kind] -= len(dropped)


def preview_etag(item: Dict[str, Any], st: os.stat_result, kind: str) -> str:
    return f'"{item["libraryId"]}-{kind}-{int(st.st_mtime)}-{st.st_size}"'


# ── thumbnails on disk ────────────────────────────────────────────────────────
#
# A tile seen once is kept as a small WebP under <data_path>/cache/nas-thumbs
# (outside data/, so backups skip it), named after the file's time in the
# index: serving it never wakes the NAS, a rescan that sees a new file time
# gives a new name. The budget is settings.library_thumb_cache_mb; the least
# recently served files go first. Only thumbnails: the viewer's larger
# rendition stays in RAM. Deleting the folder costs nothing but re-reads.

_DISK_TOUCH_AFTER = 24 * 3600  # refresh a file's time at most once a day
_disk_lock = threading.Lock()
_disk_bytes: Optional[int] = None


def _disk_root() -> Path:
    return settings.data_path / "cache" / "nas-thumbs"


def _disk_enabled() -> bool:
    return settings.library_thumb_cache_mb > 0


def _disk_file(user_id: int, item_id: str, mtime: Any) -> Path:
    safe = re.sub(r"[^A-Za-z0-9_-]", "_", item_id)
    return _disk_root() / str(int(user_id)) / safe[:2] / f"{safe}-{int(float(mtime or 0))}.webp"


def _disk_get(path: Path) -> Optional[bytes]:
    try:
        data = path.read_bytes()
    except OSError:
        return None
    try:
        import time as _time
        if _time.time() - path.stat().st_mtime > _DISK_TOUCH_AFTER:
            os.utime(path)
    except OSError:
        pass
    return data


def _disk_total() -> int:
    total = 0
    root = _disk_root()
    if root.exists():
        for f in root.rglob("*.webp"):
            try:
                total += f.stat().st_size
            except OSError:
                pass
    return total


def _disk_prune(limit: int) -> None:
    """Drop the least recently served thumbnails down to 90 % of the budget."""
    global _disk_bytes
    files = []
    for f in _disk_root().rglob("*.webp"):
        try:
            st = f.stat()
            files.append((st.st_mtime, st.st_size, f))
        except OSError:
            pass
    files.sort()
    total = sum(size for _, size, _ in files)
    target = int(limit * 0.9)
    for _, size, f in files:
        if total <= target:
            break
        try:
            f.unlink()
            total -= size
        except OSError:
            pass
    _disk_bytes = total


def _disk_put(path: Path, data: bytes) -> None:
    global _disk_bytes
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        # an older rendition of the same frame (the file changed on the NAS)
        stem = path.name.rsplit("-", 1)[0]
        for old in path.parent.glob(f"{stem}-*.webp"):
            if old != path:
                try:
                    old.unlink()
                except OSError:
                    pass
        tmp = path.with_suffix(".tmp")
        tmp.write_bytes(data)
        os.replace(tmp, path)
    except OSError:
        logger.debug("Thumbnail not kept on disk: %s", path, exc_info=True)
        return
    limit = settings.library_thumb_cache_mb * 1024 * 1024
    with _disk_lock:
        if _disk_bytes is None:
            _disk_bytes = _disk_total()
        else:
            _disk_bytes += len(data)
        if _disk_bytes > limit:
            _disk_prune(limit)


def _disk_drop(user_id: int, item_id: str) -> None:
    folder = _disk_file(user_id, item_id, 0).parent
    stem = _disk_file(user_id, item_id, 0).name.rsplit("-", 1)[0]
    for f in folder.glob(f"{stem}-*.webp") if folder.exists() else []:
        try:
            f.unlink()
        except OSError:
            pass


def _decode(source: Path, edge: int):
    """The frame at roughly `edge` px on its long side, reading as little of
    the file as possible. Camera JPEGs carry a ~1600 px preview in their MPF
    segment — a few hundred kB instead of the whole 10–30 MB original over SMB;
    otherwise JPEG DCT scaling decodes at 1/2…1/8 directly."""
    from PIL import Image

    img = Image.open(source)
    try:
        orientation = 1
        try:
            orientation = int(img.getexif().get(274) or 1)
        except Exception:
            pass
        main_w, main_h = img.size
        if getattr(img, "n_frames", 1) > 1 and img.format == "MPO":
            try:
                img.seek(1)
                w, h = img.size
                same_shape = bool(main_w and main_h and h) and abs(w / h - main_w / main_h) < 0.02
                if not same_shape or max(w, h) < edge * 0.9 or (w, h) == (main_w, main_h):
                    img.seek(0)
            except Exception:
                img.seek(0)
        img.draft("RGB", (edge, edge))
        out = img.copy()  # decodes (at the draft scale) and detaches from the file
    finally:
        img.close()
    method = _TRANSPOSE.get(orientation)
    if method:
        out = out.transpose(getattr(Image.Transpose, method))
    if out.mode not in ("RGB", "L"):
        out = out.convert("RGB")
    if max(out.size) > edge:
        out.thumbnail((edge, edge), Image.Resampling.LANCZOS)
    return out


def kept_thumb(user_id: int, item: Dict[str, Any],
               if_none_match: Optional[str] = None) -> Tuple[str, Optional[bytes]]:
    """(etag, bytes) of a thumbnail already kept in RAM or on disk — bytes is
    None when there is none yet or when the browser's copy is current (then
    etag == if_none_match). Never reads the NAS: named after the file time in
    the index, so a sleeping NAS is not woken for a tile that was seen."""
    etag = f'"{item["libraryId"]}-thumb-{int(float(item.get("mtime") or 0))}"'
    if if_none_match == etag:
        return etag, None
    key = f"{user_id}:{item['libraryId']}"
    cached = _cache_get("thumb", key, etag)
    if cached is None and _disk_enabled():
        cached = _disk_get(_disk_file(user_id, item["libraryId"], item.get("mtime")))
        if cached is not None:
            _cache_put("thumb", key, etag, cached)
    return etag, cached


def thumbs_on_disk() -> bool:
    return _disk_enabled()


def render_preview(user_id: int, item: Dict[str, Any], kind: str = "thumb",
                   if_none_match: Optional[str] = None) -> Tuple[str, Optional[bytes]]:
    """(etag, bytes) of a WebP preview rendered straight from the file on the
    NAS — `bytes` is None when the browser's copy (`if_none_match`) is current.
    Raises OSError when the file is gone or cannot be decoded. Blocking: call
    it through `run_on_nas`."""
    if immich.is_remote(item["path"]):
        etag = f'"{item["libraryId"]}-{kind}-{int(item["mtime"])}"'
        key = f"{user_id}:{item['libraryId']}"
        if if_none_match == etag:
            return etag, None
        data = _cache_get(kind, key, etag)
        if data is None:
            try:
                data = immich.preview(user_id, item, kind)
            except immich.ImmichError as exc:
                raise FileNotFoundError(str(exc)) from exc
            _cache_put(kind, key, etag, data)
        return etag, data
    source = Path(item["path"])
    key = f"{user_id}:{item['libraryId']}"
    disk: Optional[Path] = None
    if kind == "thumb" and _disk_enabled():
        disk = _disk_file(user_id, item["libraryId"], item.get("mtime"))
        etag, cached = kept_thumb(user_id, item, if_none_match)
        if cached is not None or if_none_match == etag:
            return etag, cached
    else:
        st = source.stat()
        etag = preview_etag(item, st, kind)
        if if_none_match == etag:
            return etag, None
        cached = _cache_get(kind, key, etag)
        if cached is not None:
            return etag, cached

    # two tiles asking for the same frame render it once
    flight_key = f"{kind}:{key}:{etag}"
    with _inflight_lock:
        fut = _inflight.get(flight_key)
        owner = fut is None
        if owner:
            fut = Future()
            _inflight[flight_key] = fut
    if not owner:
        data = fut.result(timeout=NAS_TIMEOUT)
        if data is None:
            raise FileNotFoundError(str(source))
        return etag, data

    data: Optional[bytes] = None
    try:
        global _heif_ready
        if not _heif_ready:
            _ensure_heif()
            _heif_ready = True
        edge = _THUMB_SIZE if kind == "thumb" else _VIEW_SIZE
        img = _decode(source, edge) if item.get("mediaType") != "video" else _video_frame(source, edge)
        buf = io.BytesIO()
        # thumbnails are kept, so a slower, tighter encoding pays off (~20 kB)
        img.save(buf, "WEBP", quality=74 if kind == "thumb" else 86, method=5 if kind == "thumb" else 2)
        data = buf.getvalue()
        _cache_put(kind, key, etag, data)
        if disk is not None:
            _disk_put(disk, data)
    except Exception:
        logger.debug("Preview failed for %s", source, exc_info=True)
        data = None
    finally:
        fut.set_result(data)
        with _inflight_lock:
            _inflight.pop(flight_key, None)
    if data is None:
        raise FileNotFoundError(str(source))
    return etag, data


def render_thumb(user_id: int, item: Dict[str, Any]) -> Optional[bytes]:
    """A small WebP preview, or None (blocking)."""
    try:
        return render_preview(user_id, item, "thumb")[1]
    except OSError:
        return None


def media_url(user_id: int, item_id: str, kind: str) -> str:
    """A signed, auth-free URL — `<img>` cannot carry an Authorization header,
    so the signature (see media_security) is what protects the file."""
    return sign_media_url(f"/api/library/media/{user_id}/{item_id}/{kind}") or ""


# ── reading ───────────────────────────────────────────────────────────────────

def _row_to_item(row, user_id: int) -> Dict[str, Any]:
    coords = [row["lat"], row["lon"]] if row["lat"] is not None and row["lon"] is not None else None
    taken = row["taken_at"] or ""
    keys = row.keys()
    local = (row["local_at"] if "local_at" in keys else None) or taken
    zone = row["local_tz"] if "local_tz" in keys else None
    return {
        "id": f"lib:{row['id']}",
        "libraryId": row["id"],
        "source": "library",
        "filename": row["filename"],
        "relPath": row["rel_path"],
        "folderId": row["folder_id"],
        "mediaType": row["media_type"],
        "camera": row["camera"],
        # wall time at the place (what the trip's days are made of); the
        # camera's own Polish time stays in `datePl`
        "date": local,
        "datePl": taken,
        "timezone": zone,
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
        "thumbnailPath": media_url(user_id, row["id"], "thumb"),
        "previewPath": media_url(user_id, row["id"], "view"),
        "duration": row["duration"] if "duration" in keys else None,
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
    item["mtime"] = row["mtime"]
    return item


def twin_path(user_id: int, filename: str, day: Optional[str] = None) -> Optional[str]:
    """The NAS original of an uploaded copy: same file name (any extension,
    the upload may have been converted to JPEG), the same day when known."""
    stem = Path(filename).stem
    if not stem:
        return None
    with db() as conn:
        rows = conn.execute(
            "SELECT path, taken_at FROM library_items WHERE user_id=? AND media_type='photo' "
            "AND (filename=? OR filename LIKE ?) AND path NOT LIKE 'immich:%' LIMIT 20",
            (user_id, filename, stem + ".%"),
        ).fetchall()
    rows = [r for r in rows if Path(r["path"]).stem == stem]
    if day:
        same_day = [r for r in rows if (r["taken_at"] or "")[:10] == day[:10]]
        rows = same_day or ([] if len(rows) > 1 else rows)
    return rows[0]["path"] if rows else None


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
    hidden_only: bool = False,
    order: str = "date_desc",
    limit: Optional[int] = None,
    offset: int = 0,
) -> Tuple[List[Dict[str, Any]], int]:
    """Frames of the library. One that belongs to no trip is left out everywhere;
    it stays indexed only so that a trip added later can pick it up
    (`travel_id="none"` lists those, for maintenance and tests)."""
    if not modules.is_active("library"):
        return [], 0
    where = ["user_id=?"]
    params: List[Any] = [user_id]
    if hidden_only:
        where.append("hidden=1")
    elif not include_hidden:
        where.append("hidden=0")
    if travel_id == "none":
        where.append("travel_id IS NULL")
    elif travel_id:
        where.append("travel_id=?"); params.append(travel_id)
    else:
        where.append("travel_id IS NOT NULL")
    if camera:
        where.append("camera=?"); params.append(camera)
    if year:
        where.append("substr(COALESCE(local_at, taken_at),1,4)=?"); params.append(str(year))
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
        visible = "FROM library_items WHERE user_id=? AND hidden=0"
        base = f"{visible} AND travel_id IS NOT NULL"
        indexed = conn.execute(f"SELECT COUNT(*) AS n {visible}", (user_id,)).fetchone()["n"]
        total = conn.execute(f"SELECT COUNT(*) AS n {base}", (user_id,)).fetchone()["n"]
        cameras = [r["camera"] for r in conn.execute(
            f"SELECT camera, COUNT(*) AS n {base} AND camera IS NOT NULL GROUP BY camera ORDER BY camera", (user_id,)
        ).fetchall()]
        years = [r["y"] for r in conn.execute(
            f"SELECT substr(COALESCE(local_at, taken_at),1,4) AS y, COUNT(*) AS n {base} AND taken_at <> '' GROUP BY y ORDER BY y DESC",
            (user_id,),
        ).fetchall() if r["y"]]
        with_gps = conn.execute(f"SELECT COUNT(*) AS n {base} AND lat IS NOT NULL", (user_id,)).fetchone()["n"]
        videos = conn.execute(f"SELECT COUNT(*) AS n {base} AND media_type='video'", (user_id,)).fetchone()["n"]
    return {
        "total": total, "cameras": cameras, "years": years,
        "withGps": with_gps, "withoutGps": total - with_gps,
        "indexed": indexed, "unlinked": indexed - total, "videos": videos,
    }


BULK_FIELDS = ("travelId", "favorite", "hidden", "location", "coordinates")


def update_items_bulk(user_id: int, ids: List[str], patch: Dict[str, Any]) -> int:
    """Apply one patch (travel, favourite, hidden, place, coordinates) to many frames.
    A travel id must be one of the user's travels; an empty one unlinks the frames
    and lets the date rule link them again on the next match."""
    patch = {k: v for k, v in patch.items() if k in BULK_FIELDS}
    if not patch or not ids:
        return 0
    if patch.get("travelId"):
        with db() as conn:
            owned = conn.execute("SELECT 1 FROM travels WHERE id=? AND user_id=?", (patch["travelId"], user_id)).fetchone()
        if not owned:
            raise ValueError("Nie ma takiej podróży")
    count = 0
    done: List[str] = []
    for item_id in ids[:5000]:
        if update_item(user_id, str(item_id), patch, rematch=False):
            count += 1
            done.append(str(item_id))
    if done and ("travelId" in patch or "coordinates" in patch):
        # Unlocked again (date rule decides) or a new place/trip → new local day.
        match_travels(user_id, done)
    return count


def update_item(user_id: int, item_id: str, patch: Dict[str, Any], rematch: bool = True) -> Optional[Dict[str, Any]]:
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
    if rematch and ("coordinates" in patch or "travelId" in patch):
        rematch_quietly(user_id, [raw_id])  # the place's zone (and so the local day) may have changed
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
    if count:
        rematch_quietly(user_id, raw)  # the place's zone (and so the local day) may have changed
    return count


def map_pins(user_id: int, travel_ids: Optional[set] = None) -> List[Dict[str, Any]]:
    """Frames of trips that carry coordinates, in the shape the map expects."""
    if not modules.is_active("library"):
        return []
    with db() as conn:
        rows = conn.execute(
            "SELECT * FROM library_items WHERE user_id=? AND hidden=0 AND travel_id IS NOT NULL AND lat IS NOT NULL ORDER BY taken_at DESC",
            (user_id,),
        ).fetchall()
    pins = []
    for row in rows:
        if travel_ids is not None and row["travel_id"] not in travel_ids:
            continue
        pins.append({
            "id": f"lib:{row['id']}",
            "coordinates": [row["lat"], row["lon"]],
            "thumbnailPath": media_url(user_id, row["id"], "thumb"),
            "mediaType": row["media_type"],
            "location": row["location"],
            "title": row["filename"],
            "date": row["local_at"] or row["taken_at"],
            "travelId": row["travel_id"],
            "source": "library",
        })
    return pins


def storage_usage() -> Dict[str, Any]:
    """Thumbnails kept on the server's disk (within the budget) and previews in
    memory. Originals are never copied."""
    global _disk_bytes
    count = 0
    root = _disk_root()
    if root.exists():
        count = sum(1 for _ in root.rglob("*.webp"))
    with _disk_lock:
        _disk_bytes = _disk_total()
        on_disk = _disk_bytes
    with _cache_lock:
        return {
            "thumbnails": count, "bytes": on_disk,
            "limitBytes": settings.library_thumb_cache_mb * 1024 * 1024,
            "cachedInMemory": len(_caches["thumb"]) + len(_caches["view"]),
            "cachedBytes": _cache_bytes["thumb"] + _cache_bytes["view"],
        }


def touch_missing(user_id: int) -> int:
    """Flag rows whose file is gone without deleting them, so a share that is
    temporarily unmounted does not wipe the index."""
    with db() as conn:
        rows = conn.execute("SELECT id, path FROM library_items WHERE user_id=?", (user_id,)).fetchall()
        missing = [r["id"] for r in rows if not immich.is_remote(r["path"]) and not Path(r["path"]).is_file()]
        for chunk in (missing[i:i + 400] for i in range(0, len(missing), 400)):
            conn.execute(
                f"UPDATE library_items SET missing=1 WHERE user_id=? AND id IN ({','.join('?' * len(chunk))})",
                [user_id, *chunk],
            )
    return len(missing)


__all__ = [
    "add_folder", "browse", "kept_thumb", "thumbs_on_disk", "camera_for", "cancel_scan", "render_thumb", "get_item", "list_folders", "map_pins", "match_travels",
    "media_url", "meta", "purge_orphans", "query_items", "rematch_quietly", "remove_folder", "roots_status", "scan_state",
    "set_coordinates_bulk", "start_scan", "storage_usage", "touch_missing",
    "update_folder", "update_item",
]
