from fastapi import APIRouter, Depends
from pydantic import BaseModel
from typing import Optional

from ..dependencies import get_admin_user
from ..services.user_service import User, get_smtp_settings, save_smtp_settings

router = APIRouter(prefix="/api/settings", tags=["settings"])


class SmtpSettings(BaseModel):
    smtp_host: Optional[str] = None
    smtp_port: Optional[int] = 587
    smtp_user: Optional[str] = None
    smtp_password: Optional[str] = None
    smtp_from: Optional[str] = None
    smtp_admin_email: Optional[str] = None


@router.get("/smtp")
async def get_smtp(_: User = Depends(get_admin_user)):
    cfg = get_smtp_settings()
    # Never expose password
    return {k: (v if k != "smtp_password" else "***" if v else "") for k, v in cfg.items()}


@router.put("/smtp")
async def update_smtp(body: SmtpSettings, _: User = Depends(get_admin_user)):
    data = body.model_dump(exclude_none=True)
    # Don't overwrite password with placeholder
    if data.get("smtp_password") == "***":
        data.pop("smtp_password")
    save_smtp_settings({k: str(v) for k, v in data.items()})
    return {"status": "saved"}


@router.post("/smtp/test")
async def test_smtp(_: User = Depends(get_admin_user)):
    from ..services.email_service import _smtp_config, _send
    cfg = _smtp_config()
    if not cfg:
        return {"success": False, "error": "SMTP nie skonfigurowane"}
    test_to = cfg.get("smtp_admin_email") or cfg.get("smtp_user")
    ok = _send(cfg, test_to, "Test SMTP — Travels 2.0",
               "<p>Konfiguracja SMTP działa poprawnie! ✅</p>")
    return {"success": ok, "to": test_to}
