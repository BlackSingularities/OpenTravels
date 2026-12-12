"""Serves the built web app from the same process as the API.

The bundle is built once with the placeholder ``/__BASE_PATH__/`` as its Vite
base. At start-up it is copied with the placeholder replaced by the configured
``BASE_PATH``, so one published image works at ``/`` as well as under a prefix
such as ``/travels/``.
"""
from __future__ import annotations

import logging
import shutil
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, RedirectResponse

logger = logging.getLogger(__name__)

PLACEHOLDER = "/__BASE_PATH__/"
_TEXT_SUFFIXES = {".html", ".js", ".css", ".json", ".webmanifest", ".svg", ".map"}
_HASHED_SUFFIXES = {".js", ".css", ".woff", ".woff2", ".ttf", ".otf"}


def prepare_bundle(source: Path, target: Path, base_path: str) -> Path:
    """Copy the bundle to ``target`` with the real base path filled in."""
    if target.exists():
        shutil.rmtree(target)
    shutil.copytree(source, target)
    for path in target.rglob("*"):
        if path.is_file() and path.suffix in _TEXT_SUFFIXES:
            text = path.read_text(encoding="utf-8")
            if PLACEHOLDER in text:
                path.write_text(text.replace(PLACEHOLDER, base_path), encoding="utf-8")
    return target


def cache_control(path: Path) -> str:
    if path.suffix in _HASHED_SUFFIXES and path.parent.name == "assets":
        return "public, max-age=31536000, immutable"
    if path.suffix == ".html":
        # It points at content-hashed files: a stale copy keeps an old app alive.
        return "no-cache, no-store, must-revalidate"
    return "public, max-age=2592000"


class BasePathMiddleware:
    """Accepts requests that still carry the prefix.

    A proxy may strip ``/travels`` before forwarding or pass it through; both
    reach the same routes.
    """

    def __init__(self, app, base_path: str):
        self.app = app
        self.prefix = base_path.rstrip("/")

    async def __call__(self, scope, receive, send):
        if self.prefix and scope["type"] in ("http", "websocket"):
            path = scope["path"]
            if path.startswith(self.prefix + "/"):
                scope = dict(scope)
                scope["path"] = path[len(self.prefix):]
                scope["raw_path"] = scope["path"].encode("utf-8")
        await self.app(scope, receive, send)


def mount_frontend(app: FastAPI, source: Path, target: Path, base_path: str) -> bool:
    """Register the web app as the last route. False when no bundle is present."""
    if not (source / "index.html").is_file():
        logger.info("No web bundle in %s, serving the API only", source)
        return False
    root = prepare_bundle(source, target, base_path).resolve()
    index = root / "index.html"

    @app.api_route("/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    async def web_app(path: str):
        if path == "api" or path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not Found")
        if base_path != "/" and path == base_path.strip("/"):
            return RedirectResponse(base_path)
        candidate = (root / path).resolve()
        if not (candidate.is_relative_to(root) and candidate.is_file()):
            # A missing file must stay a 404, only app routes get the shell.
            if path.startswith("assets/"):
                raise HTTPException(status_code=404, detail="Not Found")
            candidate = index
        return FileResponse(candidate, headers={"Cache-Control": cache_control(candidate)})

    return True
