import base64
import hashlib
import secrets
from dataclasses import dataclass
from typing import Optional
from ..database import db
from ..config import settings
import bcrypt
from cryptography.fernet import Fernet, InvalidToken


@dataclass
class User:
    id: int
    email: str
    username: str
    hashed_password: str
    is_active: bool
    is_approved: bool
    is_admin: bool
    is_demo: bool
    created_at: str
    approved_at: Optional[str]
    activated_at: Optional[str]
    activation_token: Optional[str]
    approval_token: Optional[str]


def _row_to_user(row) -> User:
    return User(
        id=row["id"], email=row["email"], username=row["username"],
        hashed_password=row["hashed_password"],
        is_active=bool(row["is_active"]), is_approved=bool(row["is_approved"]),
        is_admin=bool(row["is_admin"]),
        is_demo=bool(row["is_demo"]) if "is_demo" in row.keys() else False,
        created_at=row["created_at"],
        approved_at=row["approved_at"], activated_at=row["activated_at"],
        activation_token=row["activation_token"], approval_token=row["approval_token"],
    )


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode(), hashed.encode())


def create_user(username: str, email: str, password: str, is_admin: bool = False,
                is_active: bool = False, is_approved: bool = False) -> User:
    hashed = hash_password(password)
    approval_token = secrets.token_urlsafe(32) if not is_approved else None
    with db() as conn:
        cur = conn.execute(
            """INSERT INTO users (email, username, hashed_password, is_active, is_approved,
               is_admin, approval_token) VALUES (?,?,?,?,?,?,?)""",
            (email, username, hashed, int(is_active), int(is_approved),
             int(is_admin), approval_token)
        )
        new_id = cur.lastrowid
    # Query after commit
    return get_user_by_id(new_id)


def get_user_by_id(user_id: int) -> Optional[User]:
    with db() as conn:
        row = conn.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
        return _row_to_user(row) if row else None


def get_user_by_username(username: str) -> Optional[User]:
    with db() as conn:
        row = conn.execute("SELECT * FROM users WHERE username=?", (username,)).fetchone()
        return _row_to_user(row) if row else None


def get_user_by_email(email: str) -> Optional[User]:
    with db() as conn:
        row = conn.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
        return _row_to_user(row) if row else None


def get_user_by_activation_token(token: str) -> Optional[User]:
    with db() as conn:
        row = conn.execute("SELECT * FROM users WHERE activation_token=?", (token,)).fetchone()
        return _row_to_user(row) if row else None


def get_all_users() -> list[User]:
    with db() as conn:
        rows = conn.execute("SELECT * FROM users ORDER BY created_at DESC").fetchall()
        return [_row_to_user(r) for r in rows]


def get_pending_users() -> list[User]:
    with db() as conn:
        rows = conn.execute(
            "SELECT * FROM users WHERE is_approved=0 ORDER BY created_at ASC"
        ).fetchall()
        return [_row_to_user(r) for r in rows]


def approve_user(user_id: int) -> Optional[str]:
    """Approve user, generate activation token, return token."""
    token = secrets.token_urlsafe(32)
    with db() as conn:
        conn.execute(
            """UPDATE users SET is_approved=1,
               approved_at=strftime('%Y-%m-%dT%H:%M:%SZ','now'),
               activation_token=?, approval_token=NULL
               WHERE id=?""",
            (token, user_id)
        )
    return token


def activate_user(user_id: int) -> None:
    with db() as conn:
        conn.execute(
            """UPDATE users SET is_active=1,
               activated_at=strftime('%Y-%m-%dT%H:%M:%SZ','now'),
               activation_token=NULL WHERE id=?""",
            (user_id,)
        )


def reject_user(user_id: int) -> None:
    with db() as conn:
        conn.execute("DELETE FROM users WHERE id=? AND is_active=0", (user_id,))


def block_user(user_id: int) -> None:
    with db() as conn:
        conn.execute("UPDATE users SET is_active=0 WHERE id=?", (user_id,))


def unblock_user(user_id: int) -> None:
    with db() as conn:
        conn.execute("UPDATE users SET is_active=1 WHERE id=?", (user_id,))


def delete_user(user_id: int) -> None:
    with db() as conn:
        conn.execute("DELETE FROM travels WHERE user_id=?", (user_id,))
        conn.execute("DELETE FROM flights WHERE user_id=?", (user_id,))
        conn.execute("DELETE FROM car_trips WHERE user_id=?", (user_id,))
        conn.execute("DELETE FROM other_transports WHERE user_id=?", (user_id,))
        conn.execute("DELETE FROM souvenirs WHERE user_id=?", (user_id,))
        conn.execute("DELETE FROM photos WHERE user_id=?", (user_id,))
        conn.execute("DELETE FROM users WHERE id=?", (user_id,))


def get_demo_user() -> Optional[User]:
    with db() as conn:
        row = conn.execute("SELECT * FROM users WHERE is_demo=1 LIMIT 1").fetchone()
        return _row_to_user(row) if row else None


def create_demo_user() -> User:
    with db() as conn:
        cur = conn.execute(
            """INSERT INTO users (email, username, hashed_password, is_active, is_approved,
               is_admin, is_demo) VALUES (?,?,?,1,1,0,1)""",
            ("demo@travels.app", "demo", "demo_no_login")
        )
        new_id = cur.lastrowid
    return get_user_by_id(new_id)


def has_any_admin() -> bool:
    with db() as conn:
        row = conn.execute("SELECT 1 FROM users WHERE is_admin=1 LIMIT 1").fetchone()
        return row is not None


def get_smtp_settings() -> dict:
    with db() as conn:
        rows = conn.execute("SELECT key, value FROM app_settings WHERE key LIKE 'smtp_%'").fetchall()
        return {r["key"]: r["value"] for r in rows}


def save_smtp_settings(settings_dict: dict) -> None:
    with db() as conn:
        for key, value in settings_dict.items():
            conn.execute(
                "INSERT OR REPLACE INTO app_settings (key, value) VALUES (?,?)",
                (key, str(value) if value is not None else "")
            )


_ENCRYPTED_PREFIX = "enc:v1:"


def _settings_cipher() -> Fernet:
    digest = hashlib.sha256(settings.jwt_secret.encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def _encrypt_setting(value: str) -> str:
    if not value:
        return ""
    if value.startswith(_ENCRYPTED_PREFIX):
        return value
    token = _settings_cipher().encrypt(value.encode("utf-8")).decode("utf-8")
    return f"{_ENCRYPTED_PREFIX}{token}"


def _decrypt_setting(value: str) -> str:
    if not value or not value.startswith(_ENCRYPTED_PREFIX):
        return value
    token = value[len(_ENCRYPTED_PREFIX):]
    try:
        return _settings_cipher().decrypt(token.encode("utf-8")).decode("utf-8")
    except (InvalidToken, ValueError):
        return ""


def get_ai_settings(mask_secret: bool = False) -> dict:
    with db() as conn:
        rows = conn.execute("SELECT key, value FROM app_settings WHERE key LIKE 'ai_%'").fetchall()
    data = {r["key"]: r["value"] for r in rows}
    if data.get("ai_openrouter_api_key"):
        data["ai_openrouter_api_key"] = _decrypt_setting(data["ai_openrouter_api_key"])
    if mask_secret and data.get("ai_openrouter_api_key"):
        data["ai_openrouter_api_key"] = "***"
    return data


def save_ai_settings(settings_dict: dict) -> None:
    with db() as conn:
        for key, value in settings_dict.items():
            stored = str(value) if value is not None else ""
            if key == "ai_openrouter_api_key":
                stored = _encrypt_setting(stored)
            conn.execute(
                "INSERT OR REPLACE INTO app_settings (key, value) VALUES (?,?)",
                (key, stored)
            )
