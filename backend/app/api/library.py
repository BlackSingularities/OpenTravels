"""Photo library linked from the NAS.

Folders are configured here, scanned in the background and then read like any
other gallery source. The `/media/...` routes deliberately take no token: an
`<img>` cannot send one, so they are protected by the same signed-URL scheme as
the rest of the media (see `services/media_security.py`) and the signature is
verified by the middleware in `main.py` before the request ever gets here.
"""

from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Query
from fastapi import Request, Response
from fastapi.responses import FileResponse

from ..dependencies import get_current_user, get_writable_user
from ..services.user_service import User, get_effective_user_id
from ..services import library_service as lib

router = APIRouter(prefix="/api/library", tags=["library"])


def _uid(user: User) -> int:
    return get_effective_user_id(user.id)


# ── configuration ─────────────────────────────────────────────────────────────

@router.get("/status")
async def status(current_user: User = Depends(get_current_user)):
    uid = _uid(current_user)
    return {
        "roots": lib.roots_status(),
        "folders": lib.list_folders(uid),
        "meta": lib.meta(uid),
        "scan": lib.scan_state(uid),
        "storage": lib.storage_usage(),
    }


@router.get("/browse")
async def browse(path: Optional[str] = Query(None), current_user: User = Depends(get_current_user)):
    _ = current_user
    try:
        return lib.browse(path)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.post("/folders")
async def add_folder(
    path: str = Body(..., embed=True),
    label: str = Body("", embed=True),
    current_user: User = Depends(get_current_user),
):
    try:
        return lib.add_folder(_uid(current_user), path, label)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.patch("/folders/{folder_id}")
async def patch_folder(
    folder_id: str,
    label: Optional[str] = Body(None),
    enabled: Optional[bool] = Body(None),
    current_user: User = Depends(get_current_user),
):
    lib.update_folder(_uid(current_user), folder_id, label=label, enabled=enabled)
    return {"status": "saved"}


@router.delete("/folders/{folder_id}")
async def delete_folder(folder_id: str, current_user: User = Depends(get_current_user)):
    removed = lib.remove_folder(_uid(current_user), folder_id)
    return {"status": "removed", "items": removed}


# ── scanning ──────────────────────────────────────────────────────────────────

@router.post("/scan")
async def scan(
    folderIds: Optional[List[str]] = Body(None),
    full: bool = Body(False),
    current_user: User = Depends(get_current_user),
):
    return lib.start_scan(_uid(current_user), folderIds, full)


@router.post("/scan/cancel")
async def cancel_scan(current_user: User = Depends(get_current_user)):
    return lib.cancel_scan(_uid(current_user))


@router.get("/scan")
async def scan_progress(current_user: User = Depends(get_current_user)):
    return lib.scan_state(_uid(current_user))


@router.post("/match")
async def rematch(current_user: User = Depends(get_current_user)):
    return {"changed": lib.match_travels(_uid(current_user))}


# ── reading ───────────────────────────────────────────────────────────────────

@router.get("")
async def list_items(
    travel_id: Optional[str] = Query(None, description="travel id, or 'none' for unlinked frames"),
    camera: Optional[str] = Query(None),
    year: Optional[int] = Query(None),
    search: Optional[str] = Query(None),
    type: Optional[str] = Query(None, description="'photo' or 'video'"),
    gps: Optional[str] = Query(None, description="'yes' or 'no'"),
    sort: Optional[str] = Query(None),
    hidden: Optional[str] = Query(None, description="'only' lists frames hidden from the app"),
    page: int = Query(1, ge=1),
    per_page: int = Query(72, ge=1, le=500),
    current_user: User = Depends(get_current_user),
):
    uid = _uid(current_user)
    items, total = lib.query_items(
        uid, travel_id=travel_id, camera=camera, year=year, search=search,
        media_type=type, gps=gps, hidden_only=hidden == "only",
        order="missing_location" if sort == "missing_location" else (sort or "date_desc"),
        limit=per_page, offset=(page - 1) * per_page,
    )
    return {
        "total": total, "page": page, "perPage": per_page,
        "totalPages": (total + per_page - 1) // per_page,
        "items": items,
    }


@router.get("/meta")
async def library_meta(current_user: User = Depends(get_current_user)):
    return lib.meta(_uid(current_user))


@router.patch("/items/{item_id}")
async def patch_item(item_id: str, patch: Dict[str, Any] = Body(...), current_user: User = Depends(get_current_user)):
    try:
        item = lib.update_item(_uid(current_user), item_id, patch)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    if not item:
        raise HTTPException(404, "Nie ma takiego pliku w bibliotece")
    item.pop("path", None)
    return item


@router.patch("/items")
def patch_items(
    ids: List[str] = Body(...),
    patch: Dict[str, Any] = Body(...),
    current_user: User = Depends(get_writable_user),
):
    """One change for many NAS frames: travel, favourite, hidden, place name."""
    try:
        count = lib.update_items_bulk(_uid(current_user), ids, patch)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    return {"updated": count}


@router.put("/coordinates")
async def set_coordinates(
    ids: List[str] = Body(...),
    coordinates: Optional[List[float]] = Body(None),
    current_user: User = Depends(get_current_user),
):
    try:
        count = lib.set_coordinates_bulk(_uid(current_user), ids, coordinates)
    except (TypeError, ValueError) as exc:
        raise HTTPException(400, str(exc))
    return {"updated": count}


# ── media (signed URLs, no token) ─────────────────────────────────────────────

@router.get("/media/{user_id}/{item_id}/{kind}")
async def media(user_id: int, item_id: str, kind: str, request: Request):
    # async on purpose: every read of the share runs on the library's own
    # small pools (lib.run_on_nas) with a timeout, so a slow or sleeping NAS
    # can never occupy the shared threadpool the rest of the API runs on
    if kind not in ("thumb", "view", "full"):
        raise HTTPException(404, "Nieznany wariant pliku")
    item = lib.get_item(user_id, item_id)
    if not item:
        raise HTTPException(404, "Nie ma takiego pliku w bibliotece")

    if kind in ("thumb", "view"):
        # Rendered from the file on the NAS on demand; the browser keeps it
        # (ETag + long max-age), the server keeps it in RAM only.
        try:
            etag, data = await lib.run_on_nas(
                lib.render_preview, user_id, item, kind, request.headers.get("if-none-match"),
                interactive=kind == "view",
            )
        except lib.NasUnavailable:
            raise HTTPException(503, "NAS nie odpowiada — spróbuj za chwilę", headers={"Retry-After": "10"})
        except OSError:
            raise HTTPException(404, "Plik jest niedostępny — sprawdź, czy udział NAS jest podmontowany")
        cache = {"Cache-Control": "private, max-age=604800", "ETag": etag}
        if data is None:
            return Response(status_code=304, headers=cache)
        return Response(content=data, media_type="image/webp", headers=cache)

    source = Path(item["path"])
    try:
        exists = await lib.run_on_nas(source.is_file, interactive=True)
    except lib.NasUnavailable:
        raise HTTPException(503, "NAS nie odpowiada — spróbuj za chwilę", headers={"Retry-After": "10"})
    if not exists:
        raise HTTPException(404, "Plik jest niedostępny — sprawdź, czy udział NAS jest podmontowany")
    # The original is streamed straight off the share (with range support for
    # video); `inline` so the browser shows it instead of downloading it.
    return FileResponse(
        source, filename=item["filename"], content_disposition_type="inline",
        headers={"Cache-Control": "private, max-age=86400"},
    )
