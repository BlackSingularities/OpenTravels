from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from typing import Dict, Optional

from ..dependencies import get_admin_user
from ..services.user_service import User, get_smtp_settings, save_smtp_settings, get_ai_settings, save_ai_settings
from ..services.ai_editor_service import list_openrouter_models
from ..services.ai_providers import PROVIDERS, base_setting, key_setting, list_models, providers_overview
from ..services.web_search import MAX_SEARCHES, settings as web_search_settings
from ..i18n import t

router = APIRouter(prefix="/api/settings", tags=["settings"])


class SmtpSettings(BaseModel):
    smtp_host: Optional[str] = None
    smtp_port: Optional[int] = 587
    smtp_user: Optional[str] = None
    smtp_password: Optional[str] = None
    smtp_from: Optional[str] = None
    smtp_admin_email: Optional[str] = None


class ProviderSettings(BaseModel):
    apiKey: Optional[str] = None      # "***" or empty = keep the stored key
    baseUrl: Optional[str] = None
    clearKey: bool = False


class AiSettings(BaseModel):
    ai_openrouter_api_key: Optional[str] = None
    ai_openrouter_model: Optional[str] = None
    ai_openrouter_temperature: Optional[float] = 0.2
    ai_main_provider: Optional[str] = None
    # Separate slot for the GPS recorder analysis; empty model = main slot.
    ai_recorder_provider: Optional[str] = None
    ai_recorder_model: Optional[str] = None
    ai_recorder_temperature: Optional[float] = None
    # The model may search the web, at most this many times per call.
    ai_web_search: Optional[bool] = None
    ai_web_search_max: Optional[int] = Field(default=None, ge=1, le=MAX_SEARCHES)
    providers: Optional[Dict[str, ProviderSettings]] = None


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
        return {"success": False, "error": t("SMTP nie skonfigurowane")}
    test_to = cfg.get("smtp_admin_email") or cfg.get("smtp_user")
    ok = _send(cfg, test_to, t("Test SMTP w OpenTravels"),
               "<p>" + t("Konfiguracja SMTP działa poprawnie.") + "</p>")
    return {"success": ok, "to": test_to}


@router.get("/ai")
async def get_ai(_: User = Depends(get_admin_user)):
    raw = get_ai_settings(mask_secret=False)
    cfg = get_ai_settings(mask_secret=True)
    web = web_search_settings(raw)
    return {
        "ai_openrouter_api_key": cfg.get("ai_openrouter_api_key", ""),
        "ai_main_provider": cfg.get("ai_main_provider") or "openrouter",
        "ai_openrouter_model": cfg.get("ai_openrouter_model", ""),
        "ai_openrouter_temperature": float(cfg.get("ai_openrouter_temperature") or 0.2),
        "ai_recorder_provider": cfg.get("ai_recorder_provider", ""),
        "ai_recorder_model": cfg.get("ai_recorder_model", ""),
        "ai_recorder_temperature": float(cfg.get("ai_recorder_temperature") or 0.1),
        "ai_web_search": web["enabled"],
        "ai_web_search_max": web["max"],
        "apiKeyConfigured": bool(cfg.get("ai_openrouter_api_key")),
        "providers": providers_overview(raw),
    }


@router.put("/ai")
async def update_ai(body: AiSettings, _: User = Depends(get_admin_user)):
    data = body.model_dump(exclude_none=True)
    providers = data.pop("providers", None) or {}
    if data.get("ai_openrouter_api_key") in ("***", ""):
        data.pop("ai_openrouter_api_key")
    for slot in ("ai_main_provider", "ai_recorder_provider"):
        if data.get(slot) and data[slot] not in PROVIDERS:
            raise HTTPException(400, f"Nieznany dostawca: {data[slot]}")
    for pid, conf in providers.items():
        if pid not in PROVIDERS:
            raise HTTPException(400, f"Nieznany dostawca: {pid}")
        key = (conf.get("apiKey") or "").strip()
        if conf.get("clearKey"):
            data[key_setting(pid)] = ""
        elif key and key != "***":
            data[key_setting(pid)] = key
        if conf.get("baseUrl") is not None:
            url = conf["baseUrl"].strip().rstrip("/")
            if url and not url.startswith(("http://", "https://")):
                raise HTTPException(400, "Adres endpointu musi zaczynać się od http:// lub https://")
            data[base_setting(pid)] = url
    save_ai_settings({k: str(v) for k, v in data.items()})
    return {"status": "saved"}


@router.get("/ai/openrouter/models")
async def ai_models(_: User = Depends(get_admin_user)):
    return list_openrouter_models()


@router.get("/ai/models")
async def ai_provider_models(provider: str = "openrouter", _: User = Depends(get_admin_user)):
    try:
        return list_models(provider)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    except RuntimeError as exc:
        raise HTTPException(502, str(exc))
