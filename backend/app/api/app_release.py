"""Aktualizacje aplikacji Android (android/) — tylko w prywatnej instancji w sieci domowej.

Workflow `android.yml` odkłada podpisany APK i `version.json` do `persist/app/` na serwerze
domowym (montowane tylko w docker-compose.override.yml). Aplikacja pyta o `/latest` i pobiera
`/download`. Na serwerze publicznym katalogu nie ma, więc oba endpointy zwracają 404.
"""
import json
import os
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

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


@router.get("/latest")
async def latest_app_version():
    return _read_version()


@router.get("/download")
async def download_app():
    info = _read_version()
    return FileResponse(
        _release_dir() / APK_NAME,
        media_type="application/vnd.android.package-archive",
        filename=f"travels-{info['versionName']}.apk",
        headers={"Cache-Control": "no-store"},
    )
