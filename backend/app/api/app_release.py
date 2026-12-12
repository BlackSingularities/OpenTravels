"""The Android app and its updates, handed out only by the user's own server.

``APP_RELEASE_DIR`` holds the signed APK and ``version.json``. Without them both
endpoints answer 404. Only a signed-in user or the holder of a valid pairing code
may download.
"""
import json
import os
from pathlib import Path

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from fastapi.security import HTTPAuthorizationCredentials

from ..dependencies import security, user_from_token
from ..services import device_service

router = APIRouter(prefix="/api/app", tags=["app"])

APK_NAME = "travels.apk"


def _release_dir() -> Path:
    return Path(os.environ.get("APP_RELEASE_DIR", "/app/backend/app_release"))


def _read_version() -> dict:
    meta = _release_dir() / "version.json"
    apk = _release_dir() / APK_NAME
    if not meta.is_file() or not apk.is_file():
        raise HTTPException(status_code=404, detail="Brak opublikowanej wersji aplikacji")
    try:
        data = json.loads(meta.read_text(encoding="utf-8"))
        return {
            "versionCode": int(data["versionCode"]),
            "versionName": str(data.get("versionName") or data["versionCode"]),
            "notes": str(data.get("notes") or ""),
            "sizeBytes": apk.stat().st_size,
            "url": "/api/app/download",
        }
    except (ValueError, KeyError, TypeError) as exc:
        raise HTTPException(status_code=500, detail="Uszkodzony version.json") from exc


async def _allowed(code: str = "", credentials: Optional[HTTPAuthorizationCredentials] = Depends(security)) -> None:
    user = user_from_token(credentials.credentials) if credentials else None
    if not (user and user.is_active) and not device_service.code_is_valid(code):
        raise HTTPException(status_code=401, detail="Not authenticated")


@router.get("/latest", dependencies=[Depends(_allowed)])
async def latest_app_version():
    return _read_version()


@router.get("/download", dependencies=[Depends(_allowed)])
async def download_app():
    info = _read_version()
    return FileResponse(
        _release_dir() / APK_NAME,
        media_type="application/vnd.android.package-archive",
        filename=f"travels-{info['versionName']}.apk",
        headers={"Cache-Control": "no-store"},
    )
