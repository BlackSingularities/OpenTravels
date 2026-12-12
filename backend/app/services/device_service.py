"""Phones connected to this server.

Each one holds its own key, so it can be disconnected without touching the
password or the other devices. Keys and pairing codes are stored as hashes.
"""
import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

from .. import modules
from ..database import db
from .user_service import User, _now_iso, get_user_by_id

KEY_PREFIX = "otd_"
CODE_TTL_MINUTES = 10
# No 0/O, 1/I/L: the code is also typed by hand.
_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
_CODE_LENGTH = 8
# last_seen_at is for people, so it does not need a write per request.
_SEEN_EVERY = timedelta(minutes=10)


def _hash(secret: str) -> str:
    return hashlib.sha256(secret.encode("utf-8")).hexdigest()


def _iso(moment: datetime) -> str:
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


def _normalise(code: str) -> str:
    return "".join(ch for ch in (code or "").upper() if ch.isalnum())


def create_code(user_id: int) -> dict:
    """A new code replaces the previous one of the same user."""
    code = "".join(secrets.choice(_ALPHABET) for _ in range(_CODE_LENGTH))
    expires_at = _iso(datetime.now(timezone.utc) + timedelta(minutes=CODE_TTL_MINUTES))
    with db() as conn:
        conn.execute("DELETE FROM pairing_codes WHERE user_id=? OR expires_at <= ?", (user_id, _now_iso()))
        conn.execute("INSERT INTO pairing_codes (code_hash, user_id, expires_at) VALUES (?,?,?)",
                     (_hash(code), user_id, expires_at))
    return {"code": f"{code[:4]}-{code[4:]}", "expiresAt": expires_at}


def code_is_valid(code: str) -> bool:
    with db() as conn:
        return conn.execute("SELECT 1 FROM pairing_codes WHERE code_hash=? AND expires_at > ?",
                            (_hash(_normalise(code)), _now_iso())).fetchone() is not None


def claim_code(code: str) -> Optional[User]:
    """Use the code up; returns whose it was."""
    with db() as conn:
        row = conn.execute("DELETE FROM pairing_codes WHERE code_hash=? AND expires_at > ? RETURNING user_id",
                           (_hash(_normalise(code)), _now_iso())).fetchone()
    user = get_user_by_id(int(row["user_id"])) if row else None
    return user if user and user.is_active else None


def register(user_id: int, name: str, app_version: str = "") -> str:
    """Connect a device and return its key, shown to it exactly once."""
    key = KEY_PREFIX + secrets.token_urlsafe(32)
    with db() as conn:
        conn.execute("INSERT INTO devices (user_id, key_hash, name, app_version, last_seen_at) VALUES (?,?,?,?,?)",
                     (user_id, _hash(key), (name or "").strip()[:80] or "Telefon", (app_version or "")[:40], _now_iso()))
    return key


def authenticate(key: str) -> Optional[User]:
    if not modules.is_active("mobile"):
        return None
    with db() as conn:
        row = conn.execute("SELECT id, user_id, last_seen_at FROM devices WHERE key_hash=?", (_hash(key),)).fetchone()
        if not row:
            return None
        if (row["last_seen_at"] or "") < _iso(datetime.now(timezone.utc) - _SEEN_EVERY):
            conn.execute("UPDATE devices SET last_seen_at=? WHERE id=?", (_now_iso(), row["id"]))
    return get_user_by_id(int(row["user_id"]))


def list_devices(user_id: int) -> list[dict]:
    with db() as conn:
        rows = conn.execute("SELECT id, name, app_version, created_at, last_seen_at FROM devices WHERE user_id=? ORDER BY last_seen_at DESC, id DESC",
                            (user_id,)).fetchall()
    return [{"id": r["id"], "name": r["name"], "appVersion": r["app_version"],
             "createdAt": r["created_at"], "lastSeenAt": r["last_seen_at"]} for r in rows]


def update_version(key: str, app_version: str) -> None:
    with db() as conn:
        conn.execute("UPDATE devices SET app_version=?, last_seen_at=? WHERE key_hash=?",
                     (app_version[:40], _now_iso(), _hash(key)))


def disconnect(user_id: int, device_id: int) -> bool:
    with db() as conn:
        return conn.execute("DELETE FROM devices WHERE id=? AND user_id=?", (device_id, user_id)).rowcount > 0


def disconnect_key(key: str) -> None:
    with db() as conn:
        conn.execute("DELETE FROM devices WHERE key_hash=?", (_hash(key),))
