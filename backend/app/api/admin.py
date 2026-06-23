from fastapi import APIRouter, HTTPException, Depends, BackgroundTasks
from pydantic import BaseModel

from ..dependencies import get_admin_user
from ..services.user_service import (
    User, get_all_users, get_pending_users, approve_user,
    reject_user, block_user, unblock_user, delete_user, get_user_by_id, get_smtp_settings,
    set_user_data_owner, clear_user_data_owner,
)
from ..services.email_service import send_activation_email
from ..config import settings

router = APIRouter(prefix="/api/admin", tags=["admin"])


class LinkAccountBody(BaseModel):
    owner_user_id: int


def _user_dict(u: User) -> dict:
    owner = get_user_by_id(u.data_owner_user_id) if u.data_owner_user_id else None
    return {
        "id": u.id, "username": u.username, "email": u.email,
        "is_active": u.is_active, "is_approved": u.is_approved, "is_admin": u.is_admin,
        "data_owner_user_id": u.data_owner_user_id,
        "data_owner_username": owner.username if owner else None,
        "created_at": u.created_at, "approved_at": u.approved_at, "activated_at": u.activated_at,
    }


@router.get("/users")
async def list_users(_: User = Depends(get_admin_user)):
    return [_user_dict(u) for u in get_all_users()]


@router.get("/users/pending")
async def list_pending(_: User = Depends(get_admin_user)):
    return [_user_dict(u) for u in get_pending_users()]


@router.post("/users/{user_id}/approve")
async def approve(user_id: int, bg: BackgroundTasks, _: User = Depends(get_admin_user)):
    user = get_user_by_id(user_id)
    if not user:
        raise HTTPException(404, "Użytkownik nie istnieje")
    if user.is_approved:
        raise HTTPException(409, "Użytkownik jest już zatwierdzony")

    token = approve_user(user_id)
    activation_url = f"{settings.app_base_url}/activate?token={token}"

    cfg = get_smtp_settings()
    if cfg.get("smtp_host") and cfg.get("smtp_user"):
        bg.add_task(send_activation_email, user.email, user.username, activation_url)
        return {"status": "approved", "email_sent": True}
    else:
        return {
            "status": "approved",
            "email_sent": False,
            "activation_link": activation_url,
            "message": "SMTP nie skonfigurowane — przekaż link ręcznie",
        }


@router.post("/users/{user_id}/reject")
async def reject(user_id: int, admin: User = Depends(get_admin_user)):
    user = get_user_by_id(user_id)
    if not user:
        raise HTTPException(404, "Użytkownik nie istnieje")
    if user.is_admin:
        raise HTTPException(403, "Nie można odrzucić admina")
    reject_user(user_id)
    return {"status": "rejected"}


@router.post("/users/{user_id}/block")
async def block(user_id: int, admin: User = Depends(get_admin_user)):
    user = get_user_by_id(user_id)
    if not user:
        raise HTTPException(404, "Użytkownik nie istnieje")
    if user.id == admin.id:
        raise HTTPException(403, "Nie możesz zablokować własnego konta")
    block_user(user_id)
    return {"status": "blocked"}


@router.post("/users/{user_id}/unblock")
async def unblock(user_id: int, _: User = Depends(get_admin_user)):
    user = get_user_by_id(user_id)
    if not user:
        raise HTTPException(404, "Użytkownik nie istnieje")
    unblock_user(user_id)
    return {"status": "unblocked"}


@router.post("/users/{user_id}/link")
async def link_account_data(user_id: int, body: LinkAccountBody, _: User = Depends(get_admin_user)):
    try:
        effective_owner_id = set_user_data_owner(user_id, body.owner_user_id)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    owner = get_user_by_id(effective_owner_id)
    return {
        "status": "linked",
        "data_owner_user_id": effective_owner_id,
        "data_owner_username": owner.username if owner else None,
    }


@router.post("/users/{user_id}/unlink")
async def unlink_account_data(user_id: int, _: User = Depends(get_admin_user)):
    user = get_user_by_id(user_id)
    if not user:
        raise HTTPException(404, "Użytkownik nie istnieje")
    clear_user_data_owner(user_id)
    return {"status": "unlinked"}


@router.delete("/users/{user_id}")
async def delete(user_id: int, admin: User = Depends(get_admin_user)):
    user = get_user_by_id(user_id)
    if not user:
        raise HTTPException(404, "Użytkownik nie istnieje")
    if user.id == admin.id:
        raise HTTPException(403, "Nie możesz usunąć własnego konta")
    if user.is_admin:
        raise HTTPException(403, "Nie można usunąć konta administratora")
    delete_user(user_id)
    return {"status": "deleted"}
