from fastapi import APIRouter, Depends
from pydantic import BaseModel
from typing import Optional

from ..dependencies import get_admin_user
from ..services.user_service import User, get_smtp_settings, save_smtp_settings, get_ai_settings, save_ai_settings
from ..services.ai_editor_service import list_openrouter_models

router = APIRouter(prefix="/api/settings", tags=["settings"])


class SmtpSettings(BaseModel):
    smtp_host: Optional[str] = None
    smtp_port: Optional[int] = 587
    smtp_user: Optional[str] = None
    smtp_password: Optional[str] = None
    smtp_from: Optional[str] = None
    smtp_admin_email: Optional[str] = None


class AiSettings(BaseModel):
    ai_openrouter_api_key: Optional[str] = None
    ai_openrouter_model: Optional[str] = None
    ai_openrouter_temperature: Optional[float] = 0.2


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


@router.get("/ai")
async def get_ai(_: User = Depends(get_admin_user)):
    cfg = get_ai_settings(mask_secret=True)
    return {
        "ai_openrouter_api_key": cfg.get("ai_openrouter_api_key", ""),
        "ai_openrouter_model": cfg.get("ai_openrouter_model", ""),
        "ai_openrouter_temperature": float(cfg.get("ai_openrouter_temperature") or 0.2),
        "apiKeyConfigured": bool(cfg.get("ai_openrouter_api_key")),
    }


@router.put("/ai")
async def update_ai(body: AiSettings, _: User = Depends(get_admin_user)):
    data = body.model_dump(exclude_none=True)
    if data.get("ai_openrouter_api_key") == "***":
        data.pop("ai_openrouter_api_key")
    save_ai_settings({k: str(v) for k, v in data.items()})
    return {"status": "saved"}


@router.get("/ai/openrouter/models")
async def ai_models(_: User = Depends(get_admin_user)):
    return list_openrouter_models()
