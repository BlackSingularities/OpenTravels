import os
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
from ..database import db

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


@router.get("/analytics")
async def analytics(_: User = Depends(get_admin_user)):
    with db() as conn:
        # Users
        users_total = conn.execute("SELECT COUNT(*) FROM users WHERE is_demo=0").fetchone()[0]
        users_active = conn.execute("SELECT COUNT(*) FROM users WHERE is_active=1 AND is_approved=1 AND is_demo=0").fetchone()[0]
        users_pending = conn.execute("SELECT COUNT(*) FROM users WHERE is_approved=0 AND is_demo=0").fetchone()[0]
        users_blocked = conn.execute("SELECT COUNT(*) FROM users WHERE is_active=0 AND is_approved=1 AND is_demo=0").fetchone()[0]
        users_admin = conn.execute("SELECT COUNT(*) FROM users WHERE is_admin=1 AND is_demo=0").fetchone()[0]

        # Content counts (excluding demo user)
        demo_row = conn.execute("SELECT id FROM users WHERE is_demo=1 LIMIT 1").fetchone()
        demo_id = demo_row[0] if demo_row else -1

        travels_total = conn.execute(
            "SELECT COUNT(*) FROM travels WHERE user_id != ? AND id != 'demo-seed-version'", (demo_id,)
        ).fetchone()[0]
        photos_total = conn.execute("SELECT COUNT(*) FROM photos WHERE user_id != ?", (demo_id,)).fetchone()[0]
        flights_total = conn.execute("SELECT COUNT(*) FROM flights WHERE user_id != ?", (demo_id,)).fetchone()[0]
        souvenirs_total = conn.execute("SELECT COUNT(*) FROM souvenirs WHERE user_id != ?", (demo_id,)).fetchone()[0]
        car_trips_total = conn.execute("SELECT COUNT(*) FROM car_trips WHERE user_id != ?", (demo_id,)).fetchone()[0]
        other_transports_total = conn.execute("SELECT COUNT(*) FROM other_transports WHERE user_id != ?", (demo_id,)).fetchone()[0]

        # Top users by travel count
        top_users = conn.execute("""
            SELECT u.username, u.email, COUNT(t.id) as travel_count
            FROM users u
            LEFT JOIN travels t ON t.user_id = u.id AND t.id != 'demo-seed-version'
            WHERE u.is_demo = 0
            GROUP BY u.id
            ORDER BY travel_count DESC
            LIMIT 10
        """).fetchall()

        # Registrations last 14 days
        regs = conn.execute("""
            SELECT DATE(created_at) as day, COUNT(*) as cnt
            FROM users
            WHERE is_demo = 0
              AND created_at >= DATE('now', '-13 days')
            GROUP BY day
            ORDER BY day
        """).fetchall()

    # DB file size
    db_size_bytes = 0
    try:
        db_size_bytes = os.path.getsize(str(settings.db_path))
    except OSError:
        pass

    return {
        "users": {
            "total": users_total,
            "active": users_active,
            "pending": users_pending,
            "blocked": users_blocked,
            "admins": users_admin,
        },
        "content": {
            "travels": travels_total,
            "photos": photos_total,
            "flights": flights_total,
            "car_trips": car_trips_total,
            "other_transports": other_transports_total,
            "souvenirs": souvenirs_total,
        },
        "top_users": [
            {"username": r[0], "email": r[1], "travel_count": r[2]}
            for r in top_users
        ],
        "registrations_14d": [
            {"day": r[0], "count": r[1]}
            for r in regs
        ],
        "db_size_bytes": db_size_bytes,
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
