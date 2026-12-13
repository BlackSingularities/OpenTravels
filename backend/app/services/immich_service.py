"""Photos from an Immich server, read through its API and never copied.

A connected server is a row of ``library_folders`` whose path is ``immich:<address>``;
its photos are rows of ``library_items`` like any other, so the gallery, the map and
the matching to trips need no knowledge of Immich. Only photos taken during a trip,
and not far away from it, are indexed: the rest of the Immich library stays there.
"""
from __future__ import annotations

import hashlib
import json
import math
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable, Iterable, Optional
from urllib import error, request
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

from ..database import db
from ..instance import home_timezone
from .outbound import check_url, http
from .user_service import _decrypt_setting, _encrypt_setting

PREFIX = "immich:"
# Somebody who stayed at home uploads to the same Immich on the same days.
NEAR_KM = 200
_PAGE = 1000


class ImmichError(ValueError):
    """The message is for the user."""


def is_remote(path: str) -> bool:
    return path.startswith(PREFIX)


def _clean(url: str) -> str:
    url = url.strip().rstrip("/")
    return url[:-4] if url.endswith("/api") else url


def _open(server: dict, path: str, body: Optional[dict] = None, headers: Optional[dict] = None, timeout: int = 20):
    try:
        check_url(server["url"], server["trusted"])
        return http.open(request.Request(
            f"{server['url']}/api{path}",
            data=json.dumps(body).encode() if body is not None else None,
            headers={"x-api-key": server["key"], "User-Agent": "OpenTravels",
                     **({"Content-Type": "application/json"} if body is not None else {}), **(headers or {})},
        ), timeout=timeout)
    except error.HTTPError as exc:
        if exc.code in (401, 403):
            raise ImmichError("Immich odrzucił klucz API. Klucz potrzebuje uprawnień asset.read, asset.view i asset.download.")
        raise ImmichError(f"Immich odpowiedział błędem {exc.code}. Sprawdź adres i wersję serwera.")
    except ValueError as exc:
        raise ImmichError(str(exc))
    except OSError:
        raise ImmichError("Immich nie odpowiada. Sprawdź adres i sieć.")


def _search(server: dict, body: dict) -> dict:
    with _open(server, "/search/metadata", body) as r:
        try:
            return json.load(r)["assets"]
        except (ValueError, KeyError, TypeError):
            raise ImmichError("Pod tym adresem nie odpowiada Immich.")


def connect(user_id: int, url: str, key: str, label: str, trusted: bool) -> str:
    """Check the key and remember the server; the same address again replaces its key."""
    server = {"url": _clean(url), "key": key.strip(), "trusted": trusted}
    if not server["key"]:
        raise ImmichError("Wklej klucz API z ustawień konta w Immich.")
    _search(server, {"size": 1})
    folder_id = hashlib.sha1((PREFIX + server["url"]).encode()).hexdigest()[:16]
    with db() as conn:
        conn.execute(
            "INSERT INTO library_folders (id, user_id, path, label, enabled) VALUES (?,?,?,?,1) "
            "ON CONFLICT(id, user_id) DO UPDATE SET label=excluded.label, enabled=1",
            (folder_id, user_id, PREFIX + server["url"], label.strip() or urlsplit(server["url"]).hostname),
        )
        conn.execute(
            "INSERT OR REPLACE INTO library_remotes (folder_id, user_id, secret, trusted) VALUES (?,?,?,?)",
            (folder_id, user_id, _encrypt_setting(server["key"]), int(trusted)),
        )
    return folder_id


def _server(user_id: int, folder_id: str) -> dict:
    with db() as conn:
        row = conn.execute(
            "SELECT f.path, r.secret, r.trusted FROM library_folders f "
            "JOIN library_remotes r ON r.folder_id=f.id AND r.user_id=f.user_id WHERE f.id=? AND f.user_id=?",
            (folder_id, user_id),
        ).fetchone()
    if not row:
        raise ImmichError("Ten serwer Immich nie jest już podłączony.")
    return {"url": row["path"][len(PREFIX):], "key": _decrypt_setting(row["secret"]), "trusted": bool(row["trusted"])}


# ── trips ─────────────────────────────────────────────────────────────────────

def _points(value: Any) -> Iterable[tuple[float, float]]:
    """Every [lat, lon] of a record, wherever it sits."""
    if isinstance(value, dict):
        for k, v in value.items():
            if k.lower().endswith("coordinates") and isinstance(v, list) and len(v) == 2 and all(isinstance(x, (int, float)) for x in v):
                yield v[0], v[1]
            else:
                yield from _points(v)
    elif isinstance(value, list):
        for v in value:
            yield from _points(v)


def _trips(user_id: int) -> list[tuple[str, str, list]]:
    with db() as conn:
        trips = {}
        for row in conn.execute("SELECT id, data FROM travels WHERE user_id=?", (user_id,)):
            data = json.loads(row["data"])
            start = (data.get("startDate") or "")[:10]
            if start:
                trips[row["id"]] = (start, (data.get("endDate") or start)[:10], set(_points(data)))
        for table in ("flights", "car_trips", "other_transports"):
            for row in conn.execute(f"SELECT data FROM {table} WHERE user_id=?", (user_id,)):
                data = json.loads(row["data"])
                if data.get("travelId") in trips:
                    trips[data["travelId"]][2].update(_points(data))
    return [(start, end, list(points)) for start, end, points in trips.values()]


def _km(a: tuple, b: tuple) -> float:
    la, lb = math.radians(a[0]), math.radians(b[0])
    h = math.sin((lb - la) / 2) ** 2 + math.cos(la) * math.cos(lb) * math.sin(math.radians(b[1] - a[1]) / 2) ** 2
    return 12742 * math.asin(math.sqrt(min(1, h)))


def _belongs(day: str, at: Optional[tuple], trips: list) -> bool:
    return any(
        start <= day <= end and (at is None or not points or any(_km(at, p) <= NEAR_KM for p in points))
        for start, end, points in trips
    )


def _periods(trips: list) -> list[tuple[date, date]]:
    """Days to ask for, a day wider for time zones, with overlapping trips joined."""
    out: list[tuple[date, date]] = []
    for start, end, _ in sorted(trips):
        try:
            a, b = date.fromisoformat(start) - timedelta(days=1), date.fromisoformat(end) + timedelta(days=2)
        except ValueError:
            continue
        if out and a <= out[-1][1]:
            out[-1] = (out[-1][0], max(b, out[-1][1]))
        else:
            out.append((a, b))
    return out


def _moment(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def assets(user_id: int, folder_id: str, progress: Callable[[int], bool]) -> list[tuple]:
    """Rows for ``library_items`` (without the leading id) of every photo taken on a trip.

    ``progress`` gets the number of photos so far and returns True to stop."""
    from .library_service import INDEX_REV

    server = _server(user_id, folder_id)
    trips = _trips(user_id)
    home = ZoneInfo(home_timezone())
    with db() as conn:
        # Immich often shows the very folders this app reads as well.
        own = {(r["filename"].lower(), r["size"]) for r in conn.execute(
            "SELECT filename, size FROM library_items WHERE user_id=? AND folder_id<>?", (user_id, folder_id))}
    rows: dict[str, tuple] = {}
    for start, end in _periods(trips):
        page: Optional[str] = "1"
        while page:
            found = _search(server, {
                "takenAfter": f"{start}T00:00:00.000Z", "takenBefore": f"{end}T00:00:00.000Z",
                "withExif": True, "size": _PAGE, "page": int(page),
            })
            for a in found.get("items") or []:
                if a.get("type") not in ("IMAGE", "VIDEO") or a.get("isTrashed"):
                    continue
                exif = a.get("exifInfo") or {}
                lat, lon = exif.get("latitude"), exif.get("longitude")
                at = (lat, lon) if lat is not None and lon is not None else None
                taken = _moment(a["fileCreatedAt"])
                local_day = (a.get("localDateTime") or a["fileCreatedAt"])[:10]
                name, size = a.get("originalFileName") or a["id"], exif.get("fileSizeInByte") or 0
                if not _belongs(local_day, at, trips) or (size and (name.lower(), size) in own):
                    continue
                changed = _moment(a.get("updatedAt") or a["fileCreatedAt"]).timestamp()
                camera = " ".join(dict.fromkeys(x for x in (exif.get("make"), exif.get("model")) if x)) or None
                rows[a["id"]] = (
                    f"{PREFIX}{a['id']}", name, name, "video" if a["type"] == "VIDEO" else "photo", camera,
                    taken.astimezone(home).strftime("%Y-%m-%dT%H:%M:%S"), "exif", lat, lon, "exif" if at else None,
                    exif.get("exifImageWidth"), exif.get("exifImageHeight"), size, changed, INDEX_REV,
                    _seconds(a.get("duration")),
                )
            page = found.get("nextPage")
            if progress(len(rows)):
                return []
    return list(rows.values())


# ── pictures ──────────────────────────────────────────────────────────────────

def _asset(item: dict) -> str:
    return item["path"][len(PREFIX):]


def _seconds(value) -> Optional[float]:
    """Immich gives a video's length as "H:MM:SS.ffffff" (photos: "0:00:00.00000")."""
    try:
        h, m, s = str(value).split(":")
        total = int(h) * 3600 + int(m) * 60 + float(s)
    except (ValueError, TypeError):
        return None
    return round(total, 1) or None


def preview(user_id: int, item: dict, kind: str) -> bytes:
    size = "thumbnail" if kind == "thumb" else "preview"
    with _open(_server(user_id, item["folderId"]), f"/assets/{_asset(item)}/thumbnail?size={size}") as r:
        return r.read()


def original(user_id: int, item: dict, byte_range: Optional[str]):
    """The open answer of Immich: the photo itself, or the video in a form browsers play."""
    path = "video/playback" if item["mediaType"] == "video" else "original"
    return _open(_server(user_id, item["folderId"]), f"/assets/{_asset(item)}/{path}",
                 headers={"Range": byte_range} if byte_range else None, timeout=60)
