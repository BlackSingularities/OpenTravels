import os
from typing import List, Optional
from fastapi import APIRouter, HTTPException, Depends, BackgroundTasks, UploadFile, File, Form
from pydantic import BaseModel

from ..dependencies import get_admin_user
from ..services.user_service import (
    User, get_all_users, get_pending_users, approve_user,
    reject_user, block_user, unblock_user, delete_user, get_user_by_id, get_smtp_settings,
    set_user_data_owner, clear_user_data_owner, get_effective_user_id,
    ensure_activation_token, activate_user, is_awaiting_activation, is_expired,
    create_reset_token, clear_reset_token, set_password, revoke_sessions,
    update_user_profile, get_user_by_username, get_user_by_email,
)
from ..services.email_service import send_activation_email, send_password_reset_email, smtp_configured
from starlette.concurrency import run_in_threadpool
from ..services import media_service
from ..services import admin_insights_service as insights
from ..services import editor_service
from ..config import settings
from ..database import db

router = APIRouter(prefix="/api/admin", tags=["admin"])


class LinkAccountBody(BaseModel):
    owner_user_id: int


class SendLinkBody(BaseModel):
    send_email: bool = True
    regenerate: bool = False


class SetPasswordBody(BaseModel):
    password: str


class UpdateUserBody(BaseModel):
    username: Optional[str] = None
    email: Optional[str] = None
    is_admin: Optional[bool] = None


class MediaPathsBody(BaseModel):
    paths: List[str]


class MediaCropBody(BaseModel):
    path: str
    x: float
    y: float
    width: float
    height: float


class DanglingRefItem(BaseModel):
    entityType: str
    entityId: Optional[str] = None
    travelId: Optional[str] = None
    field: str
    value: str


class DanglingRefsBody(BaseModel):
    items: List[DanglingRefItem]


def _status(u: User) -> str:
    if not u.is_approved:
        return "pending"
    if is_awaiting_activation(u):
        return "awaiting_activation"
    return "active" if u.is_active else "blocked"


def _activation_url(token: str) -> str:
    return f"{settings.app_base_url}/activate?token={token}"


def _reset_url(token: str) -> str:
    return f"{settings.app_base_url}/reset-password?token={token}"


def _user_dict(u: User) -> dict:
    owner = get_user_by_id(u.data_owner_user_id) if u.data_owner_user_id else None
    awaiting = is_awaiting_activation(u)
    reset_valid = bool(u.reset_token and u.reset_token_expires_at and not is_expired(u.reset_token_expires_at))
    return {
        "status": _status(u),
        # The activation link stays retrievable until it is used: the e-mail may
        # never arrive, so the admin must be able to pass it on by hand.
        "activation_link": _activation_url(u.activation_token) if awaiting and u.activation_token else None,
        "activation_expires_at": u.activation_token_expires_at if awaiting else None,
        "activation_expired": bool(awaiting and is_expired(u.activation_token_expires_at)),
        "reset_link": _reset_url(u.reset_token) if reset_valid else None,
        "reset_expires_at": u.reset_token_expires_at if reset_valid else None,
        "password_changed_at": u.password_changed_at,
        "last_login_at": u.last_login_at,
        "id": u.id, "username": u.username, "email": u.email,
        "is_active": u.is_active, "is_approved": u.is_approved, "is_admin": u.is_admin,
        "data_owner_user_id": u.data_owner_user_id,
        "data_owner_username": owner.username if owner else None,
        "created_at": u.created_at, "approved_at": u.approved_at, "activated_at": u.activated_at,
    }


import time as _time

@router.get("/analytics")
async def analytics(_: User = Depends(get_admin_user)):
    t0 = _time.monotonic()
    with db() as conn:
        # ── Users ────────────────────────────────────────────────
        users_total    = conn.execute("SELECT COUNT(*) FROM users WHERE is_demo=0").fetchone()[0]
        users_active   = conn.execute("SELECT COUNT(*) FROM users WHERE is_active=1 AND is_approved=1 AND is_demo=0").fetchone()[0]
        users_pending  = conn.execute("SELECT COUNT(*) FROM users WHERE is_approved=0 AND is_demo=0").fetchone()[0]
        users_blocked  = conn.execute("SELECT COUNT(*) FROM users WHERE is_active=0 AND is_approved=1 AND is_demo=0").fetchone()[0]
        users_admin    = conn.execute("SELECT COUNT(*) FROM users WHERE is_admin=1 AND is_demo=0").fetchone()[0]
        # Activation funnel: registered → approved → activated
        users_approved   = conn.execute("SELECT COUNT(*) FROM users WHERE is_approved=1 AND is_demo=0").fetchone()[0]
        # Accounts from before e-mail activation have no activated_at but are active.
        users_activated  = conn.execute(
            "SELECT COUNT(*) FROM users WHERE (activated_at IS NOT NULL OR (is_active=1 AND is_approved=1)) AND is_demo=0"
        ).fetchone()[0]

        # ── Content (excluding demo) ──────────────────────────────
        demo_row = conn.execute("SELECT id FROM users WHERE is_demo=1 LIMIT 1").fetchone()
        demo_id  = demo_row[0] if demo_row else -1

        travels_total         = conn.execute("SELECT COUNT(*) FROM travels WHERE user_id != ? AND id != 'demo-seed-version'", (demo_id,)).fetchone()[0]
        photos_total          = conn.execute("SELECT COUNT(*) FROM photos WHERE user_id != ?", (demo_id,)).fetchone()[0]
        flights_total         = conn.execute("SELECT COUNT(*) FROM flights WHERE user_id != ?", (demo_id,)).fetchone()[0]
        expenses_total        = conn.execute("SELECT COUNT(*) FROM expenses WHERE user_id != ?", (demo_id,)).fetchone()[0]
        car_trips_total       = conn.execute("SELECT COUNT(*) FROM car_trips WHERE user_id != ?", (demo_id,)).fetchone()[0]
        other_transports_total= conn.execute("SELECT COUNT(*) FROM other_transports WHERE user_id != ?", (demo_id,)).fetchone()[0]

        # ── Per-user averages ─────────────────────────────────────
        active_users_count = max(users_active, 1)
        avg_travels  = round(travels_total  / active_users_count, 1)
        avg_photos   = round(photos_total   / active_users_count, 1)
        avg_flights  = round(flights_total  / active_users_count, 1)

        # ── Top users: travels + photos ───────────────────────────
        top_users = conn.execute("""
            SELECT u.username,
                   COUNT(DISTINCT CASE WHEN t.id != 'demo-seed-version' THEN t.id END) AS travel_count,
                   COUNT(DISTINCT p.id) AS photo_count
            FROM users u
            LEFT JOIN travels t  ON t.user_id = u.id
            LEFT JOIN photos  p  ON p.user_id = u.id
            WHERE u.is_demo = 0
            GROUP BY u.id
            ORDER BY travel_count DESC, photo_count DESC
            LIMIT 10
        """).fetchall()

        # ── Registrations last 30 days (daily) ───────────────────
        regs = conn.execute("""
            SELECT DATE(created_at) AS day, COUNT(*) AS cnt
            FROM users
            WHERE is_demo = 0 AND created_at >= DATE('now', '-29 days')
            GROUP BY day ORDER BY day
        """).fetchall()

        # ── Registrations last 12 months (monthly) ───────────────
        regs_monthly = conn.execute("""
            SELECT strftime('%Y-%m', created_at) AS month, COUNT(*) AS cnt
            FROM users
            WHERE is_demo = 0 AND created_at >= DATE('now', '-365 days')
            GROUP BY month ORDER BY month
        """).fetchall()

        # ── Share tokens ──────────────────────────────────────────
        shares_total = conn.execute("SELECT COUNT(*) FROM share_tokens").fetchone()[0]
        shares_active = conn.execute(
            "SELECT COUNT(*) FROM share_tokens WHERE expires_at IS NULL OR expires_at > datetime('now')"
        ).fetchone()[0]

    db_query_ms = round((_time.monotonic() - t0) * 1000, 1)

    # ── File sizes ────────────────────────────────────────────────
    db_size_bytes = 0
    images_size_bytes = 0
    try:
        db_size_bytes = os.path.getsize(str(settings.db_path))
    except OSError:
        pass
    try:
        images_path = settings.images_path
        for root, _, files in os.walk(images_path):
            for f in files:
                try:
                    images_size_bytes += os.path.getsize(os.path.join(root, f))
                except OSError:
                    pass
    except Exception:
        pass

    return {
        "users": {
            "total": users_total,
            "active": users_active,
            "pending": users_pending,
            "blocked": users_blocked,
            "admins": users_admin,
        },
        "funnel": {
            "registered": users_total,
            "approved": users_approved,
            "activated": users_activated,
            "active": users_active,
        },
        "content": {
            "travels": travels_total,
            "photos": photos_total,
            "flights": flights_total,
            "car_trips": car_trips_total,
            "other_transports": other_transports_total,
            "expenses": expenses_total,
        },
        "averages": {
            "travels_per_user": avg_travels,
            "photos_per_user": avg_photos,
            "flights_per_user": avg_flights,
        },
        "sharing": {
            "tokens_total": shares_total,
            "tokens_active": shares_active,
        },
        "top_users": [
            {"username": r[0], "travel_count": r[1], "photo_count": r[2]}
            for r in top_users
        ],
        "content_extras": insights.content_extras(),
        "registrations_30d": [{"day": r[0], "count": r[1]} for r in regs],
        "registrations_12m": [{"month": r[0], "count": r[1]} for r in regs_monthly],
        "system": {
            "db_size_bytes": db_size_bytes,
            "images_size_bytes": images_size_bytes,
            "db_query_ms": db_query_ms,
        },
    }


@router.get("/users/stats")
async def users_stats(_: User = Depends(get_admin_user)):
    return await run_in_threadpool(insights.user_stats)


@router.get("/ai-usage")
async def ai_usage(_: User = Depends(get_admin_user)):
    return insights.ai_usage()


@router.get("/activity")
async def activity(limit: int = 60, _: User = Depends(get_admin_user)):
    return insights.activity(max(1, min(limit, 200)))


@router.get("/shares")
async def shares(_: User = Depends(get_admin_user)):
    return insights.shares()


@router.delete("/shares/{share_id}")
async def revoke_share(share_id: int, _: User = Depends(get_admin_user)):
    with db() as conn:
        deleted = conn.execute("DELETE FROM share_tokens WHERE id = ?", (share_id,)).rowcount
    if not deleted:
        raise HTTPException(404, "Link nie istnieje")
    return {"status": "revoked"}


@router.get("/system")
async def system(_: User = Depends(get_admin_user)):
    return await run_in_threadpool(insights.system_info)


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
    return {"status": "approved", **await _deliver_link(user, _activation_url(token), send_activation_email, True)}


async def _deliver_link(user: User, url: str, sender, send_email: bool) -> dict:
    """Send synchronously so the admin learns whether the e-mail went out;
    the link is returned either way so it can be copied by hand."""
    sent, error = False, None
    if send_email:
        if smtp_configured():
            sent, error = await run_in_threadpool(sender, user.email, user.username, url)
        else:
            error = "SMTP nie jest skonfigurowane"
    return {
        "email_sent": sent,
        "email_error": error,
        "link": url,
        "activation_link": url,
    }


def _require_user(user_id: int) -> User:
    user = get_user_by_id(user_id)
    if not user:
        raise HTTPException(404, "Użytkownik nie istnieje")
    if user.is_demo:
        raise HTTPException(403, "Konta demo nie można modyfikować")
    return user


@router.post("/users/{user_id}/activation")
async def resend_activation(user_id: int, body: SendLinkBody, _: User = Depends(get_admin_user)):
    user = _require_user(user_id)
    if not user.is_approved:
        raise HTTPException(409, "Najpierw zatwierdź konto")
    if not is_awaiting_activation(user):
        raise HTTPException(409, "Konto jest już aktywowane")
    token = ensure_activation_token(user_id, regenerate=body.regenerate)
    result = await _deliver_link(user, _activation_url(token), send_activation_email, body.send_email)
    return {**result, "expires_at": get_user_by_id(user_id).activation_token_expires_at}


@router.post("/users/{user_id}/activate")
async def activate_manually(user_id: int, _: User = Depends(get_admin_user)):
    user = _require_user(user_id)
    if not user.is_approved:
        raise HTTPException(409, "Najpierw zatwierdź konto")
    activate_user(user_id)
    return {"status": "activated"}


@router.post("/users/{user_id}/password-reset")
async def admin_password_reset(user_id: int, body: SendLinkBody, _: User = Depends(get_admin_user)):
    user = _require_user(user_id)
    url = _reset_url(create_reset_token(user_id))
    result = await _deliver_link(user, url, send_password_reset_email, body.send_email)
    result.pop("activation_link")
    return {**result, "expires_at": get_user_by_id(user_id).reset_token_expires_at}


@router.delete("/users/{user_id}/password-reset")
async def admin_cancel_password_reset(user_id: int, _: User = Depends(get_admin_user)):
    _require_user(user_id)
    clear_reset_token(user_id)
    return {"status": "cancelled"}


@router.post("/users/{user_id}/password")
async def admin_set_password(user_id: int, body: SetPasswordBody, admin: User = Depends(get_admin_user)):
    _require_user(user_id)
    if len(body.password) < 6:
        raise HTTPException(422, "Hasło jest za krótkie (min. 6 znaków)")
    set_password(user_id, body.password)
    return {"status": "password_set", "self": user_id == admin.id}


@router.post("/users/{user_id}/revoke-sessions")
async def admin_revoke_sessions(user_id: int, admin: User = Depends(get_admin_user)):
    _require_user(user_id)
    revoke_sessions(user_id)
    return {"status": "revoked", "self": user_id == admin.id}


@router.patch("/users/{user_id}")
async def admin_update_user(user_id: int, body: UpdateUserBody, admin: User = Depends(get_admin_user)):
    user = _require_user(user_id)
    username = body.username.strip() if body.username is not None else None
    email = body.email.strip() if body.email is not None else None
    if username is not None:
        if len(username) < 2:
            raise HTTPException(422, "Nazwa użytkownika jest za krótka (min. 2 znaki)")
        other = get_user_by_username(username)
        if other and other.id != user_id:
            raise HTTPException(409, "Ta nazwa użytkownika jest już zajęta")
    if email is not None:
        if "@" not in email or "." not in email.split("@")[-1]:
            raise HTTPException(422, "Nieprawidłowy adres email")
        other = get_user_by_email(email)
        if other and other.id != user_id:
            raise HTTPException(409, "Ten adres email jest już zarejestrowany")
    if body.is_admin is False and user.id == admin.id:
        raise HTTPException(403, "Nie możesz odebrać uprawnień administratora samemu sobie")
    update_user_profile(user_id, username=username, email=email, is_admin=body.is_admin)
    return _user_dict(get_user_by_id(user_id))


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


# ---------------------------------------------------------------------------
# Media management (unused files, crop, replace)
# ---------------------------------------------------------------------------

_MAX_REPLACE_SIZE = 30 * 1024 * 1024  # 30 MB, same cap as regular image uploads


@router.get("/media")
async def media_list(_: User = Depends(get_admin_user)):
    return media_service.list_media()


@router.post("/media/delete")
async def media_delete(body: MediaPathsBody, _: User = Depends(get_admin_user)):
    if not body.paths:
        raise HTTPException(400, "Brak plików do usunięcia")
    return media_service.delete_unused(body.paths)


@router.post("/media/delete-unused")
async def media_delete_all_unused(_: User = Depends(get_admin_user)):
    listing = media_service.list_media()
    unused_paths = [i["path"] for i in listing["items"] if not i["referenced"]]
    return media_service.delete_unused(unused_paths)


@router.post("/media/orphan-thumbnails/delete")
async def media_delete_orphan_thumbnails(body: MediaPathsBody, _: User = Depends(get_admin_user)):
    if not body.paths:
        raise HTTPException(400, "Brak plików do usunięcia")
    return media_service.delete_orphan_thumbnails(body.paths)


@router.get("/photos/gallery/count")
async def gallery_photo_count(current_user: User = Depends(get_admin_user)):
    """How many rows are in the "photos" table for the admin's own account —
    shown before the destructive wipe below so the confirmation isn't a blind
    guess."""
    return {"count": editor_service.count_photos(get_effective_user_id(current_user.id))}


@router.delete("/photos/gallery")
async def wipe_gallery(current_user: User = Depends(get_admin_user)):
    """Deletes every row + file in the "photos" table for the admin's own
    account — the gallery only. Cover images, accommodation photos, souvenir
    images etc. live elsewhere and are untouched. Irreversible; the frontend
    requires an explicit confirmation with the photo count before calling this."""
    return editor_service.wipe_gallery(get_effective_user_id(current_user.id))


@router.get("/media/dangling-refs")
async def media_dangling_refs(_: User = Depends(get_admin_user)):
    return {"items": media_service.find_dangling_references()}


@router.delete("/media/dangling-refs")
async def media_clear_dangling_refs(body: DanglingRefsBody, _: User = Depends(get_admin_user)):
    if not body.items:
        raise HTTPException(400, "Brak pozycji do wyczyszczenia")
    return media_service.clear_dangling_references([item.model_dump() for item in body.items])


@router.post("/media/crop")
async def media_crop(body: MediaCropBody, _: User = Depends(get_admin_user)):
    try:
        return media_service.crop_image(body.path, body.x, body.y, body.width, body.height)
    except media_service.MediaError as exc:
        raise HTTPException(400, str(exc))


@router.post("/media/replace")
async def media_replace(
    path: str = Form(...),
    file: UploadFile = File(...),
    _: User = Depends(get_admin_user),
):
    file_bytes = await file.read()
    if len(file_bytes) > _MAX_REPLACE_SIZE:
        raise HTTPException(413, f"Plik za duży (max {_MAX_REPLACE_SIZE // 1024 // 1024} MB)")
    content_type = (file.content_type or "").split(";")[0].strip().lower()
    if content_type and not content_type.startswith("image/"):
        raise HTTPException(415, f"Niedozwolony typ pliku: {content_type}")
    try:
        return media_service.replace_image(path, file_bytes)
    except media_service.MediaError as exc:
        raise HTTPException(400, str(exc))
