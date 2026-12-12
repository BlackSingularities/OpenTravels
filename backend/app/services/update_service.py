"""New versions: of this server (GitHub releases) and of the Android app.

The server never replaces itself. With the optional ``updater`` container running it
leaves a request in ``data/update`` (see ``updater/update.sh``); without it the
administrator gets the instructions. Nothing about the installation is sent out.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional
from urllib import error, request
from urllib.parse import urlsplit

from .. import instance, modules
from ..config import settings
from ..version import VERSION

logger = logging.getLogger("travels.update")

SERVER_FEED = os.environ.get("UPDATE_FEED", "https://api.github.com/repos/BlackSingularities/OpenTravels/releases?per_page=20")
ANDROID_FEED = os.environ.get(
    "ANDROID_FEED", "https://redzikowski.com/api/releases/repos/BlackSingularities/OpenTravels-Android/releases/latest"
)
_NUMBER = re.compile(r"^v?(\d+)\.(\d+)\.(\d+)$")
_EVERY = 24 * 3600
_MAX_APK = 300 * 1024 * 1024


class UpdateError(ValueError):
    """The message is for the user."""


def number(tag: str) -> Optional[tuple[int, ...]]:
    found = _NUMBER.match(tag or "")
    return tuple(map(int, found.groups())) if found else None


def _folder() -> Path:
    return settings.data_path / "data" / "update"


def _read(name: str) -> dict:
    try:
        return json.loads((_folder() / name).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _write(name: str, value: dict) -> None:
    _folder().mkdir(parents=True, exist_ok=True)
    part = _folder() / f"{name}.part"
    part.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")
    part.replace(_folder() / name)


def _get(url: str):
    return request.urlopen(request.Request(url, headers={"User-Agent": "OpenTravels", "Accept": "application/json, */*"}), timeout=30)


# ── the server ────────────────────────────────────────────────────────────────

def _notes(body: str) -> dict[str, str]:
    """Release notes carry both languages under their own headings."""
    parts = re.split(r"^###\s+(English|Polski)\s*$", body or "", flags=re.M)
    found = {("en" if parts[i] == "English" else "pl"): parts[i + 1].strip() for i in range(1, len(parts) - 1, 2)}
    plain = (body or "").strip()
    return {"pl": found.get("pl") or found.get("en") or plain, "en": found.get("en") or found.get("pl") or plain}


def check_server() -> None:
    state = {"checkedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"), "error": "", "releases": []}
    try:
        with _get(SERVER_FEED) as r:
            found = json.load(r)
        state["releases"] = [
            {"version": ".".join(map(str, number(x["tag_name"]))), "date": (x.get("published_at") or "")[:10], "notes": _notes(x.get("body") or "")}
            for x in found if number(x.get("tag_name")) and not x.get("draft") and not x.get("prerelease")
        ]
    except error.HTTPError as exc:
        if exc.code != 404:  # no release yet
            state["error"] = "Nie udało się sprawdzić aktualizacji"
    except (OSError, ValueError, TypeError, KeyError, AttributeError):
        state["error"] = "Nie udało się sprawdzić aktualizacji"
    if state["error"]:
        state["releases"] = _read("releases.json").get("releases", [])
    _write("releases.json", state)


def helper_ready() -> bool:
    try:
        return time.time() - (_folder() / "alive").stat().st_mtime < 30
    except OSError:
        return False


def view() -> dict:
    state, own = _read("releases.json"), number(VERSION)
    newer = sorted((r for r in state.get("releases", []) if number(r["version"]) > own), key=lambda r: number(r["version"]), reverse=True)
    job = _read("status.json")
    if (_folder() / "request").exists():
        job = {"version": _read("wanted.json").get("version"), "step": "waiting", "finished": False, "error": ""}
    return {
        "version": VERSION, "enabled": instance.flag("update_check"), "checkedAt": state.get("checkedAt"),
        "error": state.get("error", ""), "newer": newer, "canInstall": helper_ready(), "job": job or None,
    }


def install(version: str) -> None:
    now = view()
    if version not in {r["version"] for r in now["newer"]}:
        raise UpdateError("Nie ma takiej wersji")
    if not now["canInstall"]:
        raise UpdateError("Kontener aktualizujący nie działa")
    if now["job"] and not now["job"]["finished"]:
        raise UpdateError("Aktualizacja już trwa")
    _write("wanted.json", {"version": version})
    part = _folder() / "request.part"
    part.write_text(version)
    part.replace(_folder() / "request")


# ── the Android app ───────────────────────────────────────────────────────────

def android_folder() -> Path:
    return settings.data_path / "data" / "app"


def check_android() -> None:
    """Fetch a newer app, so phones get it from their own server.

    The release holds ``version.json`` (versionCode, versionName, minServer, sha256,
    notes) and the APK. A damaged file or one this server is too old for is not taken."""
    folder = android_folder()
    try:
        with _get(ANDROID_FEED) as r:
            release = json.load(r)
        assets = {a["name"]: a["browser_download_url"] for a in release.get("assets", [])}
        host = urlsplit(ANDROID_FEED).hostname
        apk = next((u for n, u in assets.items() if n.endswith(".apk")), None)
        if "version.json" not in assets or not apk or any(urlsplit(u).hostname != host for u in assets.values()):
            return
        with _get(assets["version.json"]) as r:
            meta = json.loads(r.read(65536))
        have = json.loads((folder / "version.json").read_text()) if (folder / "version.json").is_file() else {}
        if int(meta["versionCode"]) <= int(have.get("versionCode", 0)) or number(str(meta.get("minServer") or "0.0.0")) > number(VERSION):
            return
        folder.mkdir(parents=True, exist_ok=True)
        part, digest, size = folder / "app.part", hashlib.sha256(), 0
        with _get(apk) as r, part.open("wb") as out:
            while chunk := r.read(1024 * 1024):
                size += len(chunk)
                if size > _MAX_APK:
                    raise ValueError("too large")
                digest.update(chunk)
                out.write(chunk)
        if digest.hexdigest() != str(meta["sha256"]).lower():
            part.unlink()
            raise ValueError("checksum")
        part.replace(folder / "travels.apk")
        (folder / "version.json").write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
        logger.info("Android app %s downloaded", meta.get("versionName"))
    except error.HTTPError as exc:
        if exc.code != 404:
            logger.warning("Android release: HTTP %s", exc.code)
    except (OSError, ValueError, TypeError, KeyError, AttributeError) as exc:
        logger.warning("Android release: %s", exc)


def check_all() -> None:
    check_server()
    if modules.is_active("mobile"):
        check_android()


async def loop() -> None:
    await asyncio.sleep(240)
    while True:
        try:
            last = _read("releases.json").get("checkedAt")
            age = time.time() - datetime.fromisoformat(last).timestamp() if last else _EVERY
            if instance.flag("update_check") and age >= _EVERY:
                await asyncio.to_thread(check_all)
        except Exception as exc:
            logger.warning("Update check: %s", exc)
        await asyncio.sleep(3600)
