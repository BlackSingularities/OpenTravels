"""First-run wizard, instance settings and the module switches."""
from typing import Dict, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials
from starlette.concurrency import run_in_threadpool
from pydantic import BaseModel
from slowapi import Limiter
from slowapi.util import get_remote_address

from .. import instance, modules
from ..auth.service import create_access_token
from ..database import db
from ..dependencies import get_admin_user, security, user_from_token
from ..services import backup_service
from ..services.user_service import User, create_user, has_any_admin, record_login

router = APIRouter(tags=["setup"])
limiter = Limiter(key_func=get_remote_address)


class SetupBody(BaseModel):
    username: str
    email: str
    password: str
    mode: Literal["solo", "household", "independent"]
    access: Literal["lan", "vpn", "internet"]
    baseUrl: str
    language: Literal["pl", "en"] = "pl"
    timezone: str = "Europe/Warsaw"
    currency: str = "PLN"


class InstanceBody(BaseModel):
    mode: Optional[str] = None
    access: Optional[str] = None
    baseUrl: Optional[str] = None
    language: Optional[str] = None
    timezone: Optional[str] = None
    currency: Optional[str] = None
    backupDaily: Optional[bool] = None
    backupKeep: Optional[int] = None
    updateCheck: Optional[bool] = None


def _settings_view() -> dict:
    return {
        **{k: instance.get(k) for k in ("mode", "access", "language", "timezone", "currency")},
        "baseUrl": instance.base_url(),
        "backupDaily": instance.flag("backup_daily"),
        "backupKeep": int(instance.get("backup_keep")),
        "updateCheck": instance.flag("update_check"),
        "setupDone": instance.flag("setup_done"),
    }


@router.get("/api/instance")
async def describe(credentials: Optional[HTTPAuthorizationCredentials] = Depends(security)):
    """What the web app needs before it can draw anything. Modules are listed
    only for signed-in users."""
    user = user_from_token(credentials.credentials) if credentials else None
    info = {
        "setupRequired": not has_any_admin(),
        "setupDone": instance.flag("setup_done"),
        "mode": instance.get("mode"),
        "language": instance.get("language"),
        "currency": instance.main_currency(),
        "registration": instance.registration(),
        "passwordReset": modules.is_active("mail"),
        "minPassword": instance.min_password_length(),
    }
    if user and user.is_active:
        info["modules"] = modules.active_map()
    return info


@router.post("/api/setup")
@limiter.limit("10/minute")
async def create_instance(request: Request, body: SetupBody):
    """Create the administrator and the basic settings. Works exactly once."""
    if has_any_admin():
        raise HTTPException(409, "Aplikacja jest już skonfigurowana")
    username, email = body.username.strip(), body.email.strip()
    if len(username) < 2:
        raise HTTPException(422, "Nazwa użytkownika jest za krótka (min. 2 znaki)")
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(422, "Nieprawidłowy adres email")
    minimum = instance.password_minimum(body.access)
    if len(body.password) < minimum:
        raise HTTPException(422, f"Hasło jest za krótkie (min. {minimum} znaków)")
    base_url = body.baseUrl.strip().rstrip("/")
    try:
        instance.check_address(body.access, base_url)
        instance.save({
            "mode": body.mode, "access": body.access, "base_url": base_url,
            "language": body.language, "timezone": body.timezone, "currency": body.currency, "setup_done": False,
        })
    except instance.InstanceError as exc:
        raise HTTPException(422, str(exc))
    user = create_user(username=username, email=email, password=body.password,
                       is_admin=True, is_active=True, is_approved=True)
    record_login(user.id)
    return {"access_token": create_access_token(user), "token_type": "bearer"}


@router.post("/api/setup/complete")
async def complete(_: User = Depends(get_admin_user)):
    instance.save({"setup_done": True})
    return {"ok": True}


@router.get("/api/settings/instance")
async def get_instance(_: User = Depends(get_admin_user)):
    return _settings_view()


@router.put("/api/settings/instance")
async def update_instance(body: InstanceBody, _: User = Depends(get_admin_user)):
    changes = body.model_dump(exclude_none=True)
    for external, internal in (("baseUrl", "base_url"), ("backupDaily", "backup_daily"), ("backupKeep", "backup_keep"), ("updateCheck", "update_check")):
        if external in changes:
            changes[internal] = changes.pop(external)
    previous_zone = instance.home_timezone()
    previous_currency = instance.main_currency()
    try:
        if "access" in changes or "base_url" in changes:
            instance.check_address(
                changes.get("access", instance.get("access")),
                str(changes.get("base_url") or instance.base_url()).strip().rstrip("/"),
            )
        if changes.get("mode") == "solo":
            with db() as conn:
                accounts = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
            if accounts > 1:
                raise instance.InstanceError("Najpierw usuń pozostałe konta. Tryb dla jednej osoby ukrywa zarządzanie nimi.")
        instance.save(changes)
    except instance.InstanceError as exc:
        raise HTTPException(422, str(exc))
    if instance.home_timezone() != previous_zone:
        # Library times were converted with the old zone; the next scan re-reads them.
        with db() as conn:
            conn.execute("UPDATE library_items SET index_rev=0")
    if instance.main_currency() != previous_currency:
        # Every stored amount in the main currency is recalculated from its own quote.
        from ..services.currency_backfill import backfill_currency_conversions
        await run_in_threadpool(backfill_currency_conversions)
    return _settings_view()


@router.get("/api/settings/modules")
async def list_modules(_: User = Depends(get_admin_user)):
    return modules.overview()


@router.put("/api/settings/modules")
async def switch_modules(body: Dict[str, bool], _: User = Depends(get_admin_user)):
    try:
        modules.set_enabled(body)
    except instance.InstanceError as exc:
        raise HTTPException(422, str(exc))
    return modules.overview()


@router.get("/api/admin/backups")
async def backups(_: User = Depends(get_admin_user)):
    return backup_service.list_backups()


@router.post("/api/admin/backups")
def create_backup(_: User = Depends(get_admin_user)):
    return {"name": backup_service.run_now()}
