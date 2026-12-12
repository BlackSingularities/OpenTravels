"""One-time invitations to a household. Only a hash of the token is stored."""
import hashlib
import secrets
from typing import Optional

from ..database import db
from .user_service import _expiry, _now_iso, get_effective_user_id

INVITE_TTL_HOURS = 24 * 7


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create(created_by: int) -> dict:
    token = secrets.token_urlsafe(32)
    expires_at = _expiry(INVITE_TTL_HOURS)
    with db() as conn:
        cur = conn.execute(
            "INSERT INTO invites (token_hash, owner_user_id, created_by, expires_at) VALUES (?,?,?,?)",
            (_hash(token), get_effective_user_id(created_by), created_by, expires_at),
        )
        return {"id": cur.lastrowid, "token": token, "expiresAt": expires_at}


def open_invites() -> list[dict]:
    with db() as conn:
        rows = conn.execute(
            "SELECT id, created_at, expires_at FROM invites WHERE used_at IS NULL AND expires_at > ? ORDER BY id DESC",
            (_now_iso(),),
        ).fetchall()
    return [{"id": r["id"], "createdAt": r["created_at"], "expiresAt": r["expires_at"]} for r in rows]


def revoke(invite_id: int) -> bool:
    with db() as conn:
        return conn.execute("DELETE FROM invites WHERE id=? AND used_at IS NULL", (invite_id,)).rowcount > 0


def is_valid(token: str) -> bool:
    with db() as conn:
        return conn.execute(
            "SELECT 1 FROM invites WHERE token_hash=? AND used_at IS NULL AND expires_at > ?", (_hash(token or ""), _now_iso())
        ).fetchone() is not None


def claim(token: str) -> Optional[int]:
    """Use the invitation up; returns whose trips the new account will share."""
    with db() as conn:
        row = conn.execute(
            "UPDATE invites SET used_at=? WHERE token_hash=? AND used_at IS NULL AND expires_at > ? RETURNING owner_user_id",
            (_now_iso(), _hash(token or ""), _now_iso()),
        ).fetchone()
    return int(row["owner_user_id"]) if row else None


def release(token: str) -> None:
    """Make the invitation usable again when the account could not be created."""
    with db() as conn:
        conn.execute("UPDATE invites SET used_at=NULL WHERE token_hash=?", (_hash(token),))
