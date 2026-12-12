"""Reminders of the signed-in person and how they are delivered."""
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from ..dependencies import get_current_user
from ..services import mailbox_service, notify_service, reminder_service as reminders
from ..services.user_service import User

router = APIRouter(prefix="/api/reminders", tags=["reminders"])


class StateBody(BaseModel):
    status: Literal["open", "done", "dismissed", "snoozed"]
    until: Optional[str] = None


class Kind(BaseModel):
    on: bool = True
    lead: int = 24


class Quiet(BaseModel):
    on: bool = True
    from_: str = "22:00"
    to: str = "07:00"
    model_config = {"populate_by_name": True, "alias_generator": lambda n: n.rstrip("_")}


class Target(BaseModel):
    id: str = ""
    type: str
    url: str
    token: str = ""
    on: bool = True


class SettingsBody(BaseModel):
    kinds: dict[str, Kind]
    checkin: dict[str, int] = {}
    quiet: Quiet
    timezone: str = ""
    email: bool = False
    phone: bool = True
    push: list[Target] = []


def _run(action, *args):
    try:
        return action(*args)
    except (reminders.ReminderError, notify_service.ChannelError) as exc:
        raise HTTPException(400, str(exc))


@router.get("")
def list_reminders(user: User = Depends(get_current_user)):
    return reminders.view(user.id)


@router.put("/items/{reminder_id}")
def set_state(reminder_id: str, body: StateBody, user: User = Depends(get_current_user)):
    _run(reminders.set_state, user.id, reminder_id, body.status, body.until)
    return reminders.view(user.id)


@router.get("/settings")
def get_settings(user: User = Depends(get_current_user)):
    return reminders.view_prefs(user.id)


@router.put("/settings")
def save_settings(body: SettingsBody, user: User = Depends(get_current_user)):
    _run(reminders.save_prefs, user.id, body.model_dump(by_alias=True), mailbox_service.is_trusted(user.is_admin))
    return reminders.view_prefs(user.id)


@router.post("/test/{channel_id}")
def test_channel(channel_id: str, user: User = Depends(get_current_user)):
    _run(reminders.test, user.id, channel_id)
    return {"ok": True}
