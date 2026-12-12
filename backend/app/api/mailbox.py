"""The signed-in person's mailbox with forwarded bookings."""
import asyncio
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from ..dependencies import get_current_user
from ..services import mailbox_service as mailbox
from ..services.user_service import User

router = APIRouter(prefix="/api/mailbox", tags=["mailbox"])
_running: set[asyncio.Task] = set()


class MailboxBody(BaseModel):
    provider: str
    host: str = ""
    port: Literal[143, 993] = 993
    username: str
    # Empty keeps the stored one.
    password: str = ""
    folder: str = "INBOX"
    tag: str = mailbox.DEFAULT_TAG
    days: int = 30
    interval: int = 5
    senders: list[str]
    enabled: bool = True


class OutlookBody(BaseModel):
    clientId: str


def _run(action, *args):
    try:
        return action(*args)
    except mailbox.MailboxError as exc:
        raise HTTPException(400, str(exc))


@router.get("")
def get(user: User = Depends(get_current_user)):
    return {**mailbox.view(user.id), "email": user.email}


@router.put("")
def save(body: MailboxBody, user: User = Depends(get_current_user)):
    _run(mailbox.save, user.id, body.model_dump(), mailbox.is_trusted(user.is_admin))
    return get(user)


@router.delete("")
def remove(user: User = Depends(get_current_user)):
    mailbox.remove(user.id)
    return {"ok": True}


@router.post("/check")
async def check(user: User = Depends(get_current_user)):
    """Starts reading; the answer comes with the next GET."""
    task = asyncio.create_task(mailbox.check(user.id))
    _running.add(task)
    task.add_done_callback(_running.discard)
    return {"ok": True}


@router.post("/messages/{message_id}/retry")
async def retry(message_id: int, user: User = Depends(get_current_user)):
    _run(mailbox.retry, user.id, message_id)
    return await check(user)


@router.post("/outlook/start")
def outlook_start(body: OutlookBody, user: User = Depends(get_current_user)):
    return _run(mailbox.outlook_start, user.id, body.clientId.strip())


@router.post("/outlook/finish")
def outlook_finish(user: User = Depends(get_current_user)):
    return {"connected": _run(mailbox.outlook_finish, user.id)}
