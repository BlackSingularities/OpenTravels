"""The Android app and its updates, handed out only by the user's own server.

The signed APK and ``version.json`` lie in ``APP_RELEASE_DIR`` (put there by hand or by
CI) or in ``data/app`` (fetched by update_service); the newer one counts. Without them
both endpoints answer 404. Only a signed-in user or the holder of a valid pairing code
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
from ..services import device_service, update_service

router = APIRouter(prefix="/api/app", tags=["app"])

APK_NAME = "travels.apk"


def _release_dir() -> Path:
    return Path(os.environ.get("APP_RELEASE_DIR", "/app/backend/app_release"))


def _read_version() -> tuple[dict, Path]:
    found = []
    for folder in (_release_dir(), update_service.android_folder()):
        meta, apk = folder / "version.json", folder / APK_NAME
        if not meta.is_file() or not apk.is_file():
            continue
        try:
            data = json.loads(meta.read_text(encoding="utf-8"))
            found.append(({
                "versionCode": int(data["versionCode"]),
                "versionName": str(data.get("versionName") or data["versionCode"]),
                "sha256": str(data.get("sha256") or ""),
                "sizeBytes": apk.stat().st_size,
                "url": "/api/app/download",
            }, apk))
        except (ValueError, KeyError, TypeError) as exc:
            raise HTTPException(status_code=500, detail="Uszkodzony version.json") from exc
    if not found:
        raise HTTPException(status_code=404, detail="Brak opublikowanej wersji aplikacji")
    return max(found, key=lambda f: f[0]["versionCode"])


async def _allowed(code: str = "", credentials: Optional[HTTPAuthorizationCredentials] = Depends(security)) -> None:
    user = user_from_token(credentials.credentials) if credentials else None
    if not (user and user.is_active) and not device_service.code_is_valid(code):
        raise HTTPException(status_code=401, detail="Not authenticated")


@router.get("/latest", dependencies=[Depends(_allowed)])
async def latest_app_version():
    return _read_version()[0]


@router.get("/download", dependencies=[Depends(_allowed)])
async def download_app():
    info, apk = _read_version()
    return FileResponse(
        apk,
        media_type="application/vnd.android.package-archive",
        filename=f"travels-{info['versionName']}.apk",
        headers={"Cache-Control": "no-store"},
    )
