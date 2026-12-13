"""The Assistant's conversations (services/assistant_service.py)."""
import json
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from slowapi import Limiter
from slowapi.util import get_remote_address

from .. import i18n
from ..dependencies import get_current_user
from ..services import assistant_service as svc
from ..services.user_service import User, get_effective_user_id

router = APIRouter(prefix="/api/assistant", tags=["assistant"])
limiter = Limiter(key_func=get_remote_address)


class _Upload:
    """A file read during the request, so the answer can be worked out after it."""

    def __init__(self, filename: str, content_type: str, data: bytes):
        self.filename, self.content_type, self._data = filename, content_type, data

    async def read(self) -> bytes:
        return self._data


class Decision(BaseModel):
    ids: list[str] = Field(default_factory=list)
    accept: bool = True


class NewThread(BaseModel):
    travelId: Optional[str] = None


def _uid(user: User) -> int:
    return get_effective_user_id(user.id)


def _run(action, *args, **kwargs):
    try:
        return action(*args, **kwargs)
    except LookupError as exc:
        raise HTTPException(404, str(exc))
    except ValueError as exc:
        raise HTTPException(400, str(exc))


def _shown(thread: dict) -> dict:
    """The server's own notes in the client's language; the conversation stays as written."""
    for m in thread["messages"]:
        if m.get("error"):
            m["error"] = i18n.translate(m["error"])
        for task in m.get("tasks") or []:
            if task.get("note"):
                task["note"] = i18n.translate(task["note"])
    return thread


@router.get("/threads")
def threads(user: User = Depends(get_current_user)):
    return svc.list_threads(_uid(user))


@router.post("/threads")
def new_thread(body: NewThread, user: User = Depends(get_current_user)):
    return svc.create_thread(_uid(user), body.travelId)


@router.get("/threads/{thread_id}")
def thread(thread_id: str, user: User = Depends(get_current_user)):
    found = svc.get_thread(_uid(user), thread_id)
    if found is None:
        raise HTTPException(404, "Nie ma takiej rozmowy")
    return _shown(found)


@router.delete("/threads/{thread_id}")
def delete_thread(thread_id: str, user: User = Depends(get_current_user)):
    if not svc.delete_thread(_uid(user), thread_id):
        raise HTTPException(404, "Nie ma takiej rozmowy")
    return {"ok": True}


@router.post("/messages")
@limiter.limit("20/minute")
async def send(
    request: Request,
    background: BackgroundTasks,
    text: str = Form(default=""),
    thread_id: Optional[str] = Form(default=None),
    travel_id: Optional[str] = Form(default=None),
    files: list[UploadFile] = File(default=[]),
    file_purposes: str = Form(default="[]"),
    user: User = Depends(get_current_user),
):
    """Store the message and answer it in the background; the client polls the thread."""
    uid = _uid(user)
    try:
        purposes = json.loads(file_purposes) if file_purposes else []
    except ValueError:
        purposes = []
    uploads = [_Upload(f.filename or "plik", f.content_type or "", await f.read()) for f in files]
    thread, answer_id = _run(svc.start_message, uid, thread_id or None, text, [u.filename for u in uploads], travel_id or None)
    background.add_task(svc.answer, uid, thread["id"], answer_id, text, uploads, purposes, travel_id or None,
                        bool(user.is_admin))
    return _shown(svc.get_thread(uid, thread["id"]))


@router.post("/threads/{thread_id}/messages/{message_id}/changes")
def decide(thread_id: str, message_id: str, body: Decision, user: User = Depends(get_current_user)):
    return _shown(_run(svc.decide_app_changes, _uid(user), thread_id, message_id, body.ids, body.accept, bool(user.is_admin)))


@router.post("/threads/{thread_id}/messages/{message_id}/tasks/{task_id}/undo")
def undo_task(thread_id: str, message_id: str, task_id: str, user: User = Depends(get_current_user)):
    return _shown(_run(svc.undo_task, _uid(user), thread_id, message_id, task_id))


@router.post("/clear")
def clear(user: User = Depends(get_current_user)):
    return svc.clear(_uid(user))
