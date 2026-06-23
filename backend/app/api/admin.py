from fastapi import APIRouter, HTTPException, Depends, BackgroundTasks

from ..dependencies import get_admin_user
from ..services.user_service import (
    User, get_all_users, get_pending_users, approve_user,
    reject_user, block_user, unblock_user, delete_user, get_user_by_id, get_smtp_settings,
)
from ..services.email_service import send_activation_email
from ..config import settings

router = APIRouter(prefix="/api/admin", tags=["admin"])


def _user_dict(u: User) -> dict:
    return {
        "id": u.id, "username": u.username, "email": u.email,
        "is_active": u.is_active, "is_approved": u.is_approved, "is_admin": u.is_admin,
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
