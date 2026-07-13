import json
from typing import Any, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field

from ..dependencies import get_current_user, get_writable_user
from ..services.user_service import User, get_effective_user_id
from ..services import ai_editor_service as svc

router = APIRouter(prefix="/api/ai", tags=["ai"])


class ApplyBody(BaseModel):
    draft: dict[str, Any]
    acceptedChangeIds: list[str]
    applyPolicy: str = "empty_only"


class ValidateBody(BaseModel):
    draft: dict[str, Any]
    acceptedChangeIds: list[str] = Field(default_factory=list)


@router.get("/config")
async def get_ai_config(current_user: User = Depends(get_current_user)):
    return svc.get_openrouter_config(mask_secret=True)


@router.get("/openrouter/models")
async def get_openrouter_models(current_user: User = Depends(get_current_user)):
    try:
        return svc.list_openrouter_models()
    except Exception as exc:
        raise HTTPException(502, str(exc))


@router.post("/editor/draft")
async def draft_ai_editor(
    mode: str = Form(...),
    travel_id: Optional[str] = Form(default=None),
    prompt: str = Form(default=""),
    apply_policy: str = Form(default="empty_only"),
    files: list[UploadFile] = File(default=[]),
    file_purposes: str = Form(default="[]"),
    current_user: User = Depends(get_writable_user),
):
    if mode not in ("create", "edit", "auto"):
        raise HTTPException(400, "Invalid AI editor mode")
    if apply_policy not in ("empty_only", "replace"):
        raise HTTPException(400, "Invalid apply policy")
    try:
        purposes = json.loads(file_purposes) if file_purposes else []
    except Exception:
        purposes = []
    try:
        return await svc.create_ai_draft(get_effective_user_id(current_user.id), mode, travel_id, prompt, apply_policy, files, purposes)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    except Exception as exc:
        raise HTTPException(502, str(exc))


@router.post("/editor/apply")
async def apply_ai_editor(body: ApplyBody, current_user: User = Depends(get_writable_user)):
    try:
        return svc.apply_ai_draft(get_effective_user_id(current_user.id), body.draft, body.acceptedChangeIds, body.applyPolicy)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    except Exception as exc:
        raise HTTPException(500, str(exc))


@router.post("/editor/validate")
async def validate_ai_editor(body: ValidateBody, current_user: User = Depends(get_writable_user)):
    return svc.validate_ai_draft(
        get_effective_user_id(current_user.id),
        body.draft,
        body.acceptedChangeIds or None,
    )
