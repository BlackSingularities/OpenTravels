import base64
import hashlib
import secrets
from datetime import datetime, timedelta, timezone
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
    data_owner_user_id: Optional[int]
    created_at: str
    approved_at: Optional[str]
    activated_at: Optional[str]
    activation_token: Optional[str]
    approval_token: Optional[str]
    plan_tier: str
    ai_limit_override_usd: Optional[float]
    subscription_started_at: Optional[str]
    activation_token_expires_at: Optional[str] = None
    reset_token: Optional[str] = None
    reset_token_expires_at: Optional[str] = None
    password_changed_at: Optional[str] = None
    last_login_at: Optional[str] = None
    token_version: int = 0


def _row_to_user(row) -> User:
    return User(
        id=row["id"], email=row["email"], username=row["username"],
        hashed_password=row["hashed_password"],
        is_active=bool(row["is_active"]), is_approved=bool(row["is_approved"]),
        is_admin=bool(row["is_admin"]),
        is_demo=bool(row["is_demo"]) if "is_demo" in row.keys() else False,
        data_owner_user_id=row["data_owner_user_id"] if "data_owner_user_id" in row.keys() else None,
        created_at=row["created_at"],
        approved_at=row["approved_at"], activated_at=row["activated_at"],
        activation_token=row["activation_token"], approval_token=row["approval_token"],
        plan_tier=row["plan_tier"] if "plan_tier" in row.keys() else "free",
        ai_limit_override_usd=row["ai_limit_override_usd"] if "ai_limit_override_usd" in row.keys() else None,
        subscription_started_at=row["subscription_started_at"] if "subscription_started_at" in row.keys() else None,
        activation_token_expires_at=_opt(row, "activation_token_expires_at"),
        reset_token=_opt(row, "reset_token"),
        reset_token_expires_at=_opt(row, "reset_token_expires_at"),
        password_changed_at=_opt(row, "password_changed_at"),
        last_login_at=_opt(row, "last_login_at"),
        token_version=int(_opt(row, "token_version") or 0),
    )


def _opt(row, key: str):
    return row[key] if key in row.keys() else None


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


def get_effective_user_id(user_id: int) -> int:
    """Return the account whose application data should be used."""
    current_id = user_id
    seen: set[int] = set()
    with db() as conn:
        for _ in range(20):
            if current_id in seen:
                return user_id
            seen.add(current_id)
            row = conn.execute(
                "SELECT data_owner_user_id FROM users WHERE id=?",
                (current_id,),
            ).fetchone()
            if not row or not row["data_owner_user_id"]:
                return current_id
            current_id = int(row["data_owner_user_id"])
    return user_id


def set_user_data_owner(user_id: int, owner_user_id: int) -> int:
    user = get_user_by_id(user_id)
    owner = get_user_by_id(owner_user_id)
    if not user or not owner:
        raise ValueError("Użytkownik nie istnieje")
    effective_owner_id = get_effective_user_id(owner_user_id)
    if effective_owner_id == user_id:
        raise ValueError("Nie można połączyć kont w pętlę")
    with db() as conn:
        conn.execute(
            "UPDATE users SET data_owner_user_id=? WHERE id=?",
            (effective_owner_id, user_id),
        )
    return effective_owner_id


def clear_user_data_owner(user_id: int) -> None:
    with db() as conn:
        conn.execute("UPDATE users SET data_owner_user_id=NULL WHERE id=?", (user_id,))


def get_pending_users() -> list[User]:
    with db() as conn:
        rows = conn.execute(
            "SELECT * FROM users WHERE is_approved=0 ORDER BY created_at ASC"
        ).fetchall()
        return [_row_to_user(r) for r in rows]


ACTIVATION_TTL_HOURS = 72
RESET_TTL_HOURS = 24


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _expiry(hours: int) -> str:
    return (datetime.now(timezone.utc) + timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%SZ")


def is_expired(expires_at: Optional[str]) -> bool:
    """A missing expiry means a legacy token issued before expiries existed — still valid."""
    if not expires_at:
        return False
    return expires_at <= _now_iso()


def approve_user(user_id: int) -> Optional[str]:
    """Approve user, generate activation token, return token."""
    token = secrets.token_urlsafe(32)
    with db() as conn:
        conn.execute(
            """UPDATE users SET is_approved=1,
               approved_at=strftime('%Y-%m-%dT%H:%M:%SZ','now'),
               activation_token=?, activation_token_expires_at=?, approval_token=NULL
               WHERE id=?""",
            (token, _expiry(ACTIVATION_TTL_HOURS), user_id)
        )
    return token


def ensure_activation_token(user_id: int, regenerate: bool = False) -> str:
    """Return a usable activation token for an approved, not yet activated user —
    the stored one while it is valid, otherwise a fresh one."""
    user = get_user_by_id(user_id)
    if user and user.activation_token and not regenerate and not is_expired(user.activation_token_expires_at):
        return user.activation_token
    token = secrets.token_urlsafe(32)
    with db() as conn:
        conn.execute(
            "UPDATE users SET activation_token=?, activation_token_expires_at=? WHERE id=?",
            (token, _expiry(ACTIVATION_TTL_HOURS), user_id),
        )
    return token


def activate_user(user_id: int) -> None:
    with db() as conn:
        conn.execute(
            """UPDATE users SET is_active=1,
               activated_at=COALESCE(activated_at, strftime('%Y-%m-%dT%H:%M:%SZ','now')),
               activation_token=NULL, activation_token_expires_at=NULL WHERE id=?""",
            (user_id,)
        )


def is_awaiting_activation(user: User) -> bool:
    return user.is_approved and not user.is_active and not user.activated_at


def create_reset_token(user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    with db() as conn:
        conn.execute(
            "UPDATE users SET reset_token=?, reset_token_expires_at=? WHERE id=?",
            (token, _expiry(RESET_TTL_HOURS), user_id),
        )
    return token


def clear_reset_token(user_id: int) -> None:
    with db() as conn:
        conn.execute("UPDATE users SET reset_token=NULL, reset_token_expires_at=NULL WHERE id=?", (user_id,))


def get_user_by_reset_token(token: str) -> Optional[User]:
    if not token:
        return None
    with db() as conn:
        row = conn.execute("SELECT * FROM users WHERE reset_token=?", (token,)).fetchone()
    user = _row_to_user(row) if row else None
    if not user or not user.reset_token_expires_at or is_expired(user.reset_token_expires_at):
        return None
    return user


def set_password(user_id: int, password: str) -> None:
    """Change the password, drop any reset token and invalidate issued JWTs."""
    with db() as conn:
        conn.execute(
            """UPDATE users SET hashed_password=?, reset_token=NULL, reset_token_expires_at=NULL,
               password_changed_at=strftime('%Y-%m-%dT%H:%M:%SZ','now'),
               token_version=COALESCE(token_version, 0) + 1 WHERE id=?""",
            (hash_password(password), user_id),
        )


def revoke_sessions(user_id: int) -> None:
    with db() as conn:
        conn.execute("UPDATE users SET token_version=COALESCE(token_version, 0) + 1 WHERE id=?", (user_id,))


def record_login(user_id: int) -> None:
    with db() as conn:
        conn.execute("UPDATE users SET last_login_at=strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id=?", (user_id,))


def update_user_profile(user_id: int, username: Optional[str] = None, email: Optional[str] = None,
                        is_admin: Optional[bool] = None) -> None:
    fields, values = [], []
    if username is not None:
        fields.append("username=?"); values.append(username)
    if email is not None:
        fields.append("email=?"); values.append(email)
    if is_admin is not None:
        fields.append("is_admin=?"); values.append(int(is_admin))
    if not fields:
        return
    with db() as conn:
        conn.execute(f"UPDATE users SET {', '.join(fields)} WHERE id=?", (*values, user_id))


def reject_user(user_id: int) -> None:
    with db() as conn:
        conn.execute("DELETE FROM ai_usage WHERE user_id=?", (user_id,))
        conn.execute("DELETE FROM users WHERE id=? AND is_active=0", (user_id,))


def block_user(user_id: int) -> None:
    with db() as conn:
        conn.execute("UPDATE users SET is_active=0 WHERE id=?", (user_id,))


def unblock_user(user_id: int) -> None:
    with db() as conn:
        conn.execute("UPDATE users SET is_active=1 WHERE id=?", (user_id,))


def delete_user(user_id: int) -> None:
    with db() as conn:
        conn.execute("UPDATE users SET data_owner_user_id=NULL WHERE data_owner_user_id=?", (user_id,))
        conn.execute("DELETE FROM ai_usage WHERE user_id=?", (user_id,))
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
    data = {r["key"]: r["value"] for r in rows}
    if data.get("smtp_password"):
        data["smtp_password"] = _decrypt_setting(data["smtp_password"])
    return data


def save_smtp_settings(settings_dict: dict) -> None:
    with db() as conn:
        for key, value in settings_dict.items():
            stored = str(value) if value is not None else ""
            if key == "smtp_password":
                stored = _encrypt_setting(stored)
            conn.execute(
                "INSERT OR REPLACE INTO app_settings (key, value) VALUES (?,?)",
                (key, stored)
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


def encrypt_legacy_sensitive_settings() -> None:
    """One-time, idempotent migration of secrets previously stored as plaintext."""
    with db() as conn:
        rows = conn.execute(
            "SELECT key, value FROM app_settings WHERE key = 'smtp_password' OR (key LIKE 'ai_%' AND key LIKE '%_api_key')"
        ).fetchall()
        for row in rows:
            value = row["value"] or ""
            if value and not value.startswith(_ENCRYPTED_PREFIX):
                conn.execute(
                    "UPDATE app_settings SET value=? WHERE key=?",
                    (_encrypt_setting(value), row["key"]),
                )


def get_ai_settings(mask_secret: bool = False) -> dict:
    with db() as conn:
        rows = conn.execute("SELECT key, value FROM app_settings WHERE key LIKE 'ai_%'").fetchall()
    data = {r["key"]: r["value"] for r in rows}
    # Every provider key (ai_<provider>_api_key) is encrypted at rest.
    for key in [k for k in data if k.endswith("_api_key")]:
        if data[key]:
            data[key] = "***" if mask_secret else _decrypt_setting(data[key])
    return data


def save_ai_settings(settings_dict: dict) -> None:
    with db() as conn:
        for key, value in settings_dict.items():
            stored = str(value) if value is not None else ""
            if key.endswith("_api_key") and stored:
                stored = _encrypt_setting(stored)
            conn.execute(
                "INSERT OR REPLACE INTO app_settings (key, value) VALUES (?,?)",
                (key, stored)
            )
