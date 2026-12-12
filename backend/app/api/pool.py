"""Pending changes: what waits for approval, accepting, rejecting and undoing."""
from typing import Any
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel

from ..dependencies import get_current_user
from ..services import pool_service as pool
from ..services.user_service import User, get_effective_user_id

router = APIRouter(prefix="/api/pool", tags=["pool"])


def _uid(user: User = Depends(get_current_user)) -> int:
    return get_effective_user_id(user.id)


def _run(action, *args, **kwargs):
    try:
        return action(*args, **kwargs)
    except pool.PoolConflict as exc:
        raise HTTPException(409, str(exc))
    except ValueError as exc:
        raise HTTPException(400, str(exc))


class ItemData(BaseModel):
    data: dict[str, Any]


class Chosen(BaseModel):
    items: dict[str, str]


class Ids(BaseModel):
    ids: list[str]


class Target(BaseModel):
    travelId: str


class DraftBody(BaseModel):
    draft: dict[str, Any]
    changeIds: list[str]


@router.get("")
def overview(uid: int = Depends(_uid)):
    return pool.overview(uid)


@router.get("/count")
def count(uid: int = Depends(_uid)):
    return pool.counts(uid)


@router.post("/draft")
def keep_draft(body: DraftBody, uid: int = Depends(_uid)):
    """Set a draft of the AI editor aside instead of saving it now."""
    changes = [c for c in body.draft.get("changes") or [] if isinstance(c, dict) and c.get("id") in body.changeIds]
    if not changes:
        raise HTTPException(400, "Nie wybrano żadnej zmiany")
    return _run(pool.store, uid, {**body.draft, "changes": changes}, kind="editor", title=str(body.draft.get("summary") or ""))


@router.patch("/items/{item_id}")
def edit(item_id: str, body: ItemData, uid: int = Depends(_uid)):
    return _run(pool.edit_item, uid, item_id, body.data)


@router.post("/reject")
def reject(body: Ids, uid: int = Depends(_uid)):
    return {"rejected": pool.reject(uid, body.ids)}


@router.post("/history/{batch_id}/undo")
def undo(batch_id: str, uid: int = Depends(_uid)):
    return _run(pool.undo, uid, batch_id)


@router.get("/sources/{source_id}/files/{attachment_id}")
def source_file(source_id: str, attachment_id: str, uid: int = Depends(_uid)):
    found = pool.attachment(uid, source_id, attachment_id)
    if not found:
        raise HTTPException(404, "Nie ma już tego pliku")
    # Came from outside: the browser must never run it in the app's origin.
    return Response(found["bytes"], media_type="application/octet-stream", headers={
        "Content-Disposition": f"attachment; filename*=UTF-8''{quote(found['filename'])}",
        "X-Content-Type-Options": "nosniff",
    })


@router.post("/{pool_id}/apply")
def apply(pool_id: str, body: Chosen, uid: int = Depends(_uid)):
    return _run(pool.apply, uid, pool_id, body.items)


@router.post("/{pool_id}/assign")
def assign(pool_id: str, body: Target, uid: int = Depends(_uid)):
    _run(pool.assign, uid, pool_id, body.travelId)
    return {"ok": True}
