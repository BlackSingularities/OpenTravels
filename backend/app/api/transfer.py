"""Export and import of trips (services/transfer_service.py)."""
from typing import List, Optional
from urllib.parse import quote

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse

from ..dependencies import get_current_user
from ..services import transfer_service as svc
from ..services.user_service import User, get_effective_user_id

router = APIRouter(prefix="/api/transfer", tags=["transfer"])

MAX_CHUNK = 32 * 1024 * 1024


def _uid(user: User = Depends(get_current_user)) -> int:
    return get_effective_user_id(user.id)


async def _run(fn, *args):
    try:
        return await run_in_threadpool(fn, *args)
    except svc.TransferError as exc:
        raise HTTPException(400, str(exc))


@router.post("/export")
async def prepare(travelId: Optional[str] = Body(None), photos: bool = Body(True), uid: int = Depends(_uid)):
    return {"url": f"/api/transfer/export/{await _run(svc.ticket, uid, travelId, photos)}"}


@router.get("/export/{key}")
async def download(key: str):
    found = svc.redeem(key)
    if not found:
        raise HTTPException(404, "Ten odnośnik wygasł, przygotuj plik jeszcze raz")
    name, pieces = await _run(svc.export, *found)
    return StreamingResponse(pieces, media_type="application/zip", headers={
        "Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}", "Cache-Control": "no-store",
    })


@router.post("/import")
async def begin(uid: int = Depends(_uid)):
    return {"id": await _run(svc.begin, uid), "chunk": MAX_CHUNK}


@router.put("/import/{token}")
async def append(token: str, request: Request, offset: int = Query(..., ge=0), uid: int = Depends(_uid)):
    body = bytearray()
    async for part in request.stream():
        body += part
        if len(body) > MAX_CHUNK:
            raise HTTPException(413, "Ten plik jest za duży")
    await _run(svc.append, uid, token, offset, bytes(body))
    return {"received": offset + len(body)}


@router.get("/import/{token}")
async def preview(token: str, uid: int = Depends(_uid)):
    return await _run(svc.preview, uid, token)


@router.delete("/import/{token}")
async def cancel(token: str, uid: int = Depends(_uid)):
    await _run(svc.cancel, uid, token)
    return {"status": "removed"}


@router.post("/import/{token}")
async def start(token: str, travelIds: List[str] = Body(...), plans: bool = Body(False), uid: int = Depends(_uid)):
    await _run(svc.start, uid, token, travelIds, plans)
    return await _run(svc.job, uid, token)


@router.get("/import/{token}/progress")
async def progress(token: str, uid: int = Depends(_uid)):
    return await _run(svc.job, uid, token)
