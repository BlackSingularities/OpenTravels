import uuid
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import Optional

from ..dependencies import get_current_user, get_writable_user
from ..services.user_service import User, get_effective_user_id
from ..database import db

router = APIRouter(tags=["sharing"])


class ShareRequest(BaseModel):
    expires_in_days: Optional[int] = None  # None = bezterminowy


@router.post("/api/travels/{travel_id}/share")
async def create_share_token(
    travel_id: str,
    body: ShareRequest,
    current_user: User = Depends(get_writable_user),
):
    uid = get_effective_user_id(current_user.id)
    with db() as conn:
        travel = conn.execute(
            "SELECT id FROM travels WHERE id = ? AND user_id = ?",
            (travel_id, uid),
        ).fetchone()
        if not travel:
            raise HTTPException(404, "Travel not found")

        token = str(uuid.uuid4())
        expires_at = None
        if body.expires_in_days is not None:
            dt = datetime.now(timezone.utc) + timedelta(days=body.expires_in_days)
            expires_at = dt.strftime("%Y-%m-%dT%H:%M:%SZ")

        conn.execute(
            "INSERT INTO share_tokens (token, travel_id, user_id, expires_at) VALUES (?, ?, ?, ?)",
            (token, travel_id, uid, expires_at),
        )
    return {"token": token, "expires_at": expires_at}


@router.get("/api/travels/{travel_id}/shares")
async def list_share_tokens(
    travel_id: str,
    current_user: User = Depends(get_current_user),
):
    uid = get_effective_user_id(current_user.id)
    with db() as conn:
        rows = conn.execute(
            "SELECT token, expires_at, created_at FROM share_tokens "
            "WHERE travel_id = ? AND user_id = ? ORDER BY created_at DESC",
            (travel_id, uid),
        ).fetchall()
    return [dict(r) for r in rows]


@router.delete("/api/shares/{token}")
async def delete_share_token(
    token: str,
    current_user: User = Depends(get_writable_user),
):
    uid = get_effective_user_id(current_user.id)
    with db() as conn:
        result = conn.execute(
            "DELETE FROM share_tokens WHERE token = ? AND user_id = ?",
            (token, uid),
        )
        if result.rowcount == 0:
            raise HTTPException(404, "Token not found")
    return {"ok": True}
