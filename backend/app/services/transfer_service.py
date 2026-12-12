"""Moving trips between installations: one zip with everything, read back with a preview.

The archive holds ``manifest.json``, ``data.json`` and ``files/``. In the data a file is
written as ``file:<name in files/>``, never as an address of this server. On the way in
every other address of the API is dropped, so a crafted archive cannot point at files of
somebody else. Passwords, keys, accounts, settings and the encrypted documents never
leave; photos from folders and Immich stay where they are.
"""
from __future__ import annotations

import json
import logging
import re
import secrets
import shutil
import threading
import time
import uuid
import zipfile
from datetime import date, datetime, timezone
from pathlib import Path, PurePosixPath
from typing import Any, Iterator, Optional

from .. import instance
from ..config import settings
from ..database import db
from .editor_service import _sanitize, generate_id
from .image_service import _resolve_existing_image_rel

logger = logging.getLogger("travels.transfer")

FORMAT = 1
FLAT = ("flights", "car_trips", "other_transports", "expenses", "photos", "recordings")
# Kept in the database only as a safety copy; the same data sits in `expenses`.
_DROPPED = ("timeline", "planViewPrevious")
_IMAGES = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif", ".heic", ".heif", ".bmp", ".tif", ".tiff"}
_MODELS = {".glb", ".gltf", ".obj", ".stl"}
# No HTML or SVG: opened from this server they could run as a part of the app.
_ALLOWED = _IMAGES | _MODELS | {
    ".mp4", ".mov", ".m4v", ".webm", ".avi", ".mkv", ".pdf", ".gpx", ".csv", ".fit", ".txt", ".ics", ".pkpass", ".docx", ".xlsx",
}
_MAX_DATA = 300 * 1024 * 1024
_SPARE = 512 * 1024 * 1024
_MARK = "file:"
_POINT = ("t", "lat", "lon", "acc", "alt", "spd", "tz_offset", "src")


class TransferError(ValueError):
    """The message is for the user."""


# ── export ────────────────────────────────────────────────────────────────────

def _roots() -> tuple[tuple[str, Path], ...]:
    data = settings.data_path
    return (
        ("/api/images/", settings.images_path),
        ("/api/models3d/legacy/", data / "data" / "models3d"),
        ("/api/models3d/", data / "assets" / "models3d"),
        ("/api/gpx/", data / "assets" / "gpx"),
        ("/api/tickets/", data / "data" / "tickets"),
        ("/api/brouter/", data / "data" / "brouter"),
    )


def _local_file(url: str, user_id: int) -> Optional[Path]:
    path = url.split("?", 1)[0]
    found = next(((root, path[len(prefix):]) for prefix, root in _roots() if path.startswith(prefix)), None)
    if not found:
        return None
    root, rel = found
    if root == settings.images_path:
        rel = _resolve_existing_image_rel(rel) or rel
    parts = PurePosixPath(rel).parts
    if parts[:1] == ("uploads",) and parts[1:2] != (str(user_id),) and instance.get("mode") == "independent":
        return None
    file = (root / rel).resolve()
    return file if file.is_relative_to(root.resolve()) and file.is_file() else None


def _collect(user_id: int, travel_id: Optional[str], photos: bool) -> tuple[dict, dict[str, Path]]:
    """The data with files renamed to their names in the archive, and those files."""
    files: dict[str, Path] = {}
    names: dict[Path, str] = {}

    def rewrite(value: Any) -> Any:
        if isinstance(value, dict):
            # thumbnails are made again by the other side
            return {k: rewrite(v) for k, v in value.items() if k != "thumbnailPath"}
        if isinstance(value, list):
            return [v for v in map(rewrite, value) if v is not None]
        if isinstance(value, str) and value.startswith("/api/"):
            file = _local_file(value, user_id)
            if not file:
                return None
            if file not in names:
                folder = re.sub(r"[^a-z0-9_-]", "", file.parent.name.lower()) or "inne"
                names[file] = f"{folder}/{len(names) + 1}_{file.name}"
                files[names[file]] = file
            return _MARK + names[file]
        return value

    out: dict[str, list] = {}
    with db() as conn:
        where, params = ("user_id=?", [user_id]) if travel_id is None else ("user_id=? AND id=?", [user_id, travel_id])
        rows = conn.execute(f"SELECT id, data FROM travels WHERE {where}", params).fetchall()
        if travel_id and not rows:
            raise TransferError("Nie ma takiej podróży")
        out["travels"] = [
            {**rewrite({k: v for k, v in json.loads(r["data"]).items() if k not in _DROPPED}), "id": r["id"]} for r in rows
        ]
        where = "user_id=?" if travel_id is None else "user_id=? AND travel_id=?"
        for table in FLAT:
            if table == "photos" and not photos:
                continue
            out[table] = []
            for r in conn.execute(f"SELECT id, travel_id, data FROM {table} WHERE {where}", params):
                record = rewrite(json.loads(r["data"]))
                out[table].append({**record, "id": r["id"], "travelId": r["travel_id"] or record.get("travelId")})
        for rec in out["recordings"]:
            rec["points"] = [[p[c] for c in _POINT] for p in conn.execute(
                f"SELECT {', '.join(_POINT)} FROM recording_points WHERE user_id=? AND recording_id=? ORDER BY t",
                (user_id, rec["id"]),
            )]
        if travel_id is None:
            out["travel_plans"] = [
                {**rewrite(json.loads(r["data"])), "id": r["id"]}
                for r in conn.execute("SELECT id, data FROM travel_plans WHERE user_id=?", (user_id,))
            ]
    return out, files


class _Sink:
    """What zipfile writes, handed out piece by piece; nothing lands on the disk."""

    def __init__(self) -> None:
        self._parts: list[bytes] = []

    def write(self, data: bytes) -> int:
        self._parts.append(bytes(data))
        return len(data)

    def flush(self) -> None:
        pass

    def take(self) -> bytes:
        data, self._parts = b"".join(self._parts), []
        return data


def export(user_id: int, travel_id: Optional[str], photos: bool) -> tuple[str, Iterator[bytes]]:
    """(file name, the archive in pieces)."""
    data, files = _collect(user_id, travel_id, photos)
    manifest = {
        "app": "OpenTravels", "format": FORMAT, "exportedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "scope": "travel" if travel_id else "account", "photos": photos,
    }
    label = (data["travels"][0].get("name") or "") if travel_id else "konto"
    label = re.sub(r"[^\w-]+", "-", label).strip("-")[:60] or "podroz"

    def pieces() -> Iterator[bytes]:
        sink = _Sink()
        with zipfile.ZipFile(sink, "w", zipfile.ZIP_STORED) as archive:
            for name, content in (("manifest.json", manifest), ("data.json", data)):
                archive.writestr(name, json.dumps(content, ensure_ascii=False), zipfile.ZIP_DEFLATED)
                yield sink.take()
            for name, file in files.items():
                info = zipfile.ZipInfo(f"files/{name}")
                if file.suffix.lower() == ".gpx":
                    info.compress_type = zipfile.ZIP_DEFLATED
                with file.open("rb") as source, archive.open(info, "w", force_zip64=True) as target:
                    while chunk := source.read(1024 * 1024):
                        target.write(chunk)
                        yield sink.take()
        yield sink.take()

    return f"opentravels-{label}-{date.today()}.zip", pieces()


# A download is a plain link, which cannot carry the login: it gets a short-lived ticket.
_tickets: dict[str, tuple[float, int, Optional[str], bool]] = {}


def ticket(user_id: int, travel_id: Optional[str], photos: bool) -> str:
    if travel_id:
        with db() as conn:
            if not conn.execute("SELECT 1 FROM travels WHERE id=? AND user_id=?", (travel_id, user_id)).fetchone():
                raise TransferError("Nie ma takiej podróży")
    now = time.time()
    for key in [k for k, v in _tickets.items() if v[0] < now]:
        _tickets.pop(key, None)
    key = secrets.token_urlsafe(32)
    _tickets[key] = (now + 120, user_id, travel_id, photos)
    return key


def redeem(key: str) -> Optional[tuple[int, Optional[str], bool]]:
    found = _tickets.get(key)
    return found[1:] if found and found[0] >= time.time() else None


# ── the archive on its way in ─────────────────────────────────────────────────

_jobs: dict[str, dict] = {}
_jobs_lock = threading.Lock()


def _folder() -> Path:
    return settings.data_path / "data" / "import"


def purge() -> None:
    """Archives nobody finished importing."""
    if _folder().is_dir():
        for file in _folder().iterdir():
            if file.stat().st_mtime < time.time() - 86400:
                file.unlink(missing_ok=True)


def _upload(user_id: int, token: str) -> Path:
    file = _folder() / f"{user_id}-{token}.zip"
    if not re.fullmatch(r"[0-9a-f]{32}", token) or not file.is_file():
        raise TransferError("Nie ma takiego pliku importu")
    return file


def begin(user_id: int) -> str:
    _folder().mkdir(parents=True, exist_ok=True)
    purge()
    token = uuid.uuid4().hex
    (_folder() / f"{user_id}-{token}.zip").touch(mode=0o600)
    return token


def append(user_id: int, token: str, offset: int, chunk: bytes) -> None:
    """The archive comes in pieces, so no proxy limit and no broken connection stops it."""
    file = _upload(user_id, token)
    if shutil.disk_usage(file.parent).free < len(chunk) + _SPARE:
        raise TransferError("Na dysku serwera brakuje miejsca")
    with file.open("r+b") as target:
        if offset > target.seek(0, 2):
            raise TransferError("Brakuje części pliku, zacznij od nowa")
        target.seek(offset)
        target.write(chunk)
        target.truncate()


def cancel(user_id: int, token: str) -> None:
    _upload(user_id, token).unlink(missing_ok=True)


def _open(file: Path) -> zipfile.ZipFile:
    try:
        return zipfile.ZipFile(file)
    except (zipfile.BadZipFile, OSError):
        raise TransferError("Ten plik jest uszkodzony albo to nie archiwum ZIP")


def _records(value: Any) -> list[dict]:
    if not isinstance(value, list):
        return []
    return [r for r in value if isinstance(r, dict) and isinstance(r.get("id"), str) and r["id"]]


def _load(archive: zipfile.ZipFile) -> tuple[dict, dict]:
    try:
        manifest = json.loads(archive.read("manifest.json")) if archive.getinfo("manifest.json").file_size < 65536 else {}
        if manifest.get("app") != "OpenTravels":
            raise KeyError
        if int(manifest.get("format") or 0) > FORMAT:
            raise TransferError("Ten plik powstał w nowszej wersji aplikacji. Najpierw zaktualizuj serwer.")
        if archive.getinfo("data.json").file_size > _MAX_DATA:
            raise TransferError("Ten plik jest za duży")
        data = json.loads(archive.read("data.json"))
        travels = [t for t in _records(data.get("travels")) if isinstance(t.get("name"), str) and isinstance(t.get("startDate"), str)]
        return manifest, {"travels": travels, **{t: _records(data.get(t)) for t in (*FLAT, "travel_plans")}}
    except TransferError:
        raise
    except (KeyError, AttributeError, TypeError, ValueError, zipfile.BadZipFile):
        raise TransferError("To nie jest plik eksportu z OpenTravels")


def preview(user_id: int, token: str) -> dict:
    with _open(_upload(user_id, token)) as archive:
        manifest, data = _load(archive)
    with db() as conn:
        mine = {r["id"]: json.loads(r["data"]) for r in conn.execute("SELECT id, data FROM travels WHERE user_id=?", (user_id,))}
        plans = {r["id"] for r in conn.execute("SELECT id FROM travel_plans WHERE user_id=?", (user_id,))}
    same = {((d.get("name") or "").casefold().strip(), (d.get("startDate") or "")[:10]) for d in mine.values()}

    def count(travel_id: str, *tables: str) -> int:
        return sum(1 for table in tables for r in data[table] if r.get("travelId") == travel_id)

    travels = [{
        "id": t["id"], "name": t["name"], "startDate": t["startDate"][:10], "endDate": str(t.get("endDate") or "")[:10],
        "exists": t["id"] in mine or (t["name"].casefold().strip(), t["startDate"][:10]) in same,
        "transport": count(t["id"], "flights", "car_trips", "other_transports"),
        "stays": len(t.get("accommodation") or []),
        "expenses": count(t["id"], "expenses"), "photos": count(t["id"], "photos"),
    } for t in data["travels"]]
    return {
        "exportedAt": manifest.get("exportedAt"), "photos": bool(manifest.get("photos")),
        "travels": sorted(travels, key=lambda t: t["startDate"], reverse=True),
        "plans": sum(1 for p in data["travel_plans"] if p["id"] not in plans),
    }


# ── import ────────────────────────────────────────────────────────────────────

def start(user_id: int, token: str, travel_ids: list[str], plans: bool) -> None:
    file = _upload(user_id, token)
    with _jobs_lock:
        if (_jobs.get(token) or {}).get("running"):
            return
        _jobs[token] = {"userId": user_id, "running": True, "done": 0, "total": 0, "error": None, "result": None}
    threading.Thread(target=_run, args=(user_id, token, file, set(travel_ids), plans), daemon=True).start()


def job(user_id: int, token: str) -> dict:
    found = _jobs.get(token)
    if not found or found["userId"] != user_id:
        raise TransferError("Nie ma takiego pliku importu")
    return {k: v for k, v in found.items() if k != "userId"}


def _run(user_id: int, token: str, file: Path, wanted: set, plans: bool) -> None:
    from .library_service import rematch_quietly

    state = _jobs[token]
    try:
        with _open(file) as archive:
            result = _import(user_id, archive, wanted, plans, state)
        file.unlink(missing_ok=True)
        rematch_quietly(user_id)  # photos from folders follow the new dates
        state["result"] = result
    except TransferError as exc:
        state["error"] = str(exc)
    except Exception:
        logger.exception("Import failed")
        state["error"] = "Importu nie udało się dokończyć. Podróże dodane wcześniej zostają."
    finally:
        state["running"] = False


def _marks(value: Any) -> int:
    """How many files a record refers to."""
    if isinstance(value, str):
        return value.startswith(_MARK)
    if isinstance(value, dict):
        return sum(map(_marks, value.values()))
    return sum(map(_marks, value)) if isinstance(value, list) else 0


def _place(archive: zipfile.ZipFile, name: str, user_id: int) -> Optional[str]:
    """Copy one file of the archive to where uploads live; its new address."""
    pure = PurePosixPath(name)
    ext = pure.suffix.lower()
    if ext not in _ALLOWED:
        return None
    try:
        info = archive.getinfo(f"files/{name}")
    except KeyError:
        return None
    if shutil.disk_usage(settings.images_path).free < info.file_size + _SPARE:
        raise TransferError("Na dysku serwera brakuje miejsca")
    # A name made here, so nothing from the archive decides where the file lands.
    stem = re.sub(r"^\d+_([0-9a-f]{12}_)?", "", pure.stem)
    unique = f"{uuid.uuid4().hex[:12]}_{re.sub(r'[^0-9A-Za-z_-]', '_', stem)[:80]}{ext}"
    if ext == ".gpx":
        folder, url = settings.data_path / "assets" / "gpx", "/api/gpx"
        kind = ""
    elif ext in _MODELS:
        folder, url = settings.data_path / "assets" / "models3d", "/api/models3d"
        kind = ""
    else:
        folder, url = settings.images_path, "/api/images"
        kind = (re.sub(r"[^a-z0-9_-]", "", pure.parent.name) or "inne") + "/"
    target = folder / "uploads" / str(user_id) / kind / unique
    target.parent.mkdir(parents=True, exist_ok=True)
    with archive.open(info) as source, target.open("wb") as out:
        # the header may lie about the size: never write more than it promised
        left = info.file_size
        while left > 0 and (chunk := source.read(min(1024 * 1024, left))):
            out.write(chunk)
            left -= len(chunk)
    if ext in _IMAGES:
        _thumbnail(target)
    return f"{url}/uploads/{user_id}/{kind}{unique}"


def _thumbnail(image: Path) -> None:
    from PIL import Image, ImageOps

    target = image.parent / ".thumbnails" / f"{image.stem}.webp"
    try:
        target.parent.mkdir(exist_ok=True)
        with Image.open(image) as img:
            img = ImageOps.exif_transpose(img)
            img.thumbnail((720, 720), Image.Resampling.LANCZOS)
            (img if img.mode in ("RGB", "L") else img.convert("RGB")).save(target, "WEBP", quality=84)
    except Exception:
        logger.debug("No thumbnail for %s", image, exc_info=True)


def _store(conn, table: str, user_id: int, record: dict) -> None:
    points = record.pop("points", None)
    if table in ("travels", "travel_plans"):
        conn.execute(f"INSERT INTO {table} (id, user_id, data) VALUES (?,?,?)", (record["id"], user_id, json.dumps(record)))
        return
    conn.execute(f"INSERT INTO {table} (id, user_id, travel_id, data) VALUES (?,?,?,?)",
                 (record["id"], user_id, record.get("travelId"), json.dumps(record)))
    if table == "recordings" and points:
        conn.executemany(
            f"INSERT OR IGNORE INTO recording_points (user_id, recording_id, {', '.join(_POINT)}) VALUES (?,?{',?' * len(_POINT)})",
            [(user_id, record["id"], *p) for p in points if isinstance(p, list) and len(p) == len(_POINT)],
        )


def _import(user_id: int, archive: zipfile.ZipFile, wanted: set, plans: bool, state: dict) -> dict:
    _, data = _load(archive)
    taken: dict[str, set] = {}
    with db() as conn:
        for table in ("travels", "travel_plans", *FLAT):
            taken[table] = {r["id"] for r in conn.execute(f"SELECT id FROM {table} WHERE user_id=?", (user_id,))}
    groups: list[dict[str, list[dict]]] = [
        {"travels": [travel], **{t: [r for r in data[t] if r.get("travelId") == travel["id"]] for t in FLAT}}
        for travel in data["travels"] if travel["id"] in wanted
    ]
    added = len(groups)
    new_plans = [p for p in data["travel_plans"] if plans and p["id"] not in taken["travel_plans"]]
    if new_plans:
        groups.append({"travel_plans": new_plans})
    state["total"] = _marks(groups) + len(groups)
    placed: dict[str, Optional[str]] = {}

    # One trip at a time: what is already in stays in when something later fails.
    for group in groups:
        # Ids stay as they were unless this account already uses them.
        renamed = {r["id"]: generate_id() for table, rows in group.items() for r in rows if r["id"] in taken[table]}

        def rewrite(value: Any, key: str = "") -> Any:
            if isinstance(value, dict):
                return {k: rewrite(v, k) for k, v in value.items() if k != "thumbnailPath"}
            if isinstance(value, list):
                return [v for v in (rewrite(v, key) for v in value) if v is not None]
            if not isinstance(value, str):
                return value
            if value.startswith(_MARK):
                name = value[len(_MARK):]
                if name not in placed:
                    placed[name] = _place(archive, name, user_id)
                state["done"] += 1
                return placed[name]
            if value.startswith("/api/"):
                return None
            if value in renamed and (len(value) >= 8 or key.lower().endswith(("id", "ids"))):
                return renamed[value]
            return value

        ready = [(table, _sanitize(rewrite(r))) for table, rows in group.items() for r in rows]
        with db() as conn:
            for table, record in ready:
                _store(conn, table, user_id, record)
                taken[table].add(record["id"])
        state["done"] += 1
    return {
        "travels": added, "photos": sum(len(g.get("photos", [])) for g in groups),
        "plans": len(new_plans), "skippedFiles": sum(1 for url in placed.values() if url is None),
    }
