"""Pairing a phone with this server and managing the connected ones."""
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials
from pydantic import BaseModel
from slowapi import Limiter
from slowapi.util import get_remote_address

from .. import instance
from ..dependencies import get_current_user, security
from ..services import device_service
from ..services.user_service import User, record_login

router = APIRouter(prefix="/api/devices", tags=["devices"])
limiter = Limiter(key_func=get_remote_address)


class DeviceBody(BaseModel):
    name: str = ""
    appVersion: str = ""


class PairBody(DeviceBody):
    code: str


def _connected(user: User, body: DeviceBody) -> dict:
    record_login(user.id)
    return {"token": device_service.register(user.id, body.name, body.appVersion),
            "username": user.username, "isAdmin": user.is_admin, "server": instance.base_url()}


@router.get("")
async def my_devices(user: User = Depends(get_current_user)):
    return device_service.list_devices(user.id)


@router.post("/code")
async def new_code(user: User = Depends(get_current_user)):
    """Short-lived, single use. The link works in any QR reader; the code after
    ``#`` never reaches server logs."""
    created = device_service.create_code(user.id)
    return {**created, "url": f"{instance.base_url()}/pair#{created['code']}"}


@router.post("/pair")
@limiter.limit("10/minute")
async def pair(request: Request, body: PairBody):
    user = device_service.claim_code(body.code)
    if not user:
        raise HTTPException(403, "Kod jest nieprawidłowy, wygasł albo został już użyty")
    return _connected(user, body)


@router.post("")
async def register_signed_in(body: DeviceBody, user: User = Depends(get_current_user),
                             credentials: HTTPAuthorizationCredentials = Depends(security)):
    """A phone that signed in with a password swaps its session for a key; one
    that already has a key reports its version."""
    if credentials.credentials.startswith(device_service.KEY_PREFIX):
        device_service.update_version(credentials.credentials, body.appVersion)
        return {"token": credentials.credentials, "username": user.username, "isAdmin": user.is_admin, "server": instance.base_url()}
    return _connected(user, body)


@router.delete("/current")
async def disconnect_this(_: User = Depends(get_current_user), credentials: HTTPAuthorizationCredentials = Depends(security)):
    device_service.disconnect_key(credentials.credentials)
    return {"ok": True}


@router.delete("/{device_id}")
async def disconnect(device_id: int, user: User = Depends(get_current_user)):
    if not device_service.disconnect(user.id, device_id):
        raise HTTPException(404, "Nie ma takiego urządzenia")
    return {"ok": True}
