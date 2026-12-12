"""Travel documents: passports, visas, insurance.

The details and the files are encrypted with the installation's secret, so a
copy of the database or of the files alone says nothing. A document belongs to
one account; ``shared`` shows it to the people who share the same trips. The
app knows nothing about visa rules: what is needed is written by the person.
"""
import json
import mimetypes
import secrets
from datetime import date
from pathlib import Path
from typing import Optional

from cryptography.fernet import InvalidToken

from ..config import settings
from ..database import db
from .user_service import _decrypt_setting, _encrypt_setting, _settings_cipher, get_effective_user_id

KINDS = ("passport", "id", "visa", "driving", "insurance", "health", "vaccination", "other")
TEXTS = {"name": 120, "holder": 120, "number": 80, "country": 80, "notes": 2000}
MAX_FILE_BYTES = 20 * 1024 * 1024
MAX_FILES = 10


class DocumentError(ValueError):
    """The message is for the user."""


def _folder() -> Path:
    return settings.data_path / "data" / "documents"


def _clean(body: dict) -> dict:
    out = {k: str(body.get(k) or "").strip()[:limit] for k, limit in TEXTS.items()}
    if not out["name"]:
        raise DocumentError("Podaj nazwę dokumentu")
    out["kind"] = body.get("kind") if body.get("kind") in KINDS else "other"
    out["status"] = "needed" if body.get("status") == "needed" else "have"
    out["shared"] = bool(body.get("shared"))
    for key in ("issued", "expires", "due"):
        value = str(body.get(key) or "")
        try:
            out[key] = date.fromisoformat(value).isoformat() if value else ""
        except ValueError:
            raise DocumentError("Niepoprawna data")
    if out["status"] == "needed" and not out["due"]:
        raise DocumentError("Podaj termin, do którego trzeba załatwić dokument")
    return out


def _read(row) -> dict:
    text = _decrypt_setting(row["data"])
    if not text:
        # The secret key has changed (e.g. a database moved without data/secret.key).
        return {"id": row["id"], "name": "", "kind": "other", "status": "have", "shared": False, "unreadable": True, "files": []}
    return {**json.loads(text), "id": row["id"], "files": json.loads(_decrypt_setting(row["files"]) or "[]")}


def list_for(user_id: int) -> list[dict]:
    """Own documents and the ones shared by people with the same trips."""
    owner = get_effective_user_id(user_id)
    with db() as conn:
        rows = conn.execute("SELECT d.*, u.username FROM documents d JOIN users u ON u.id=d.user_id").fetchall()
    out = []
    for row in rows:
        mine = row["user_id"] == user_id
        if not mine and (not row["shared"] or get_effective_user_id(row["user_id"]) != owner):
            continue
        out.append({**_read(row), "mine": mine, "owner": row["username"]})
    return sorted(out, key=lambda d: (d["status"] != "needed", d.get("due") or d.get("expires") or "9", d["name"]))


def _own(user_id: int, document_id: str) -> dict:
    with db() as conn:
        row = conn.execute("SELECT * FROM documents WHERE id=? AND user_id=?", (document_id, user_id)).fetchone()
    if not row:
        raise LookupError(document_id)
    return _read(row)


def save(user_id: int, body: dict, document_id: Optional[str] = None) -> str:
    data = _clean(body)
    files = "[]"
    if document_id:
        files = json.dumps(_own(user_id, document_id)["files"])
    document_id = document_id or "doc-" + secrets.token_hex(8)
    with db() as conn:
        conn.execute("INSERT OR REPLACE INTO documents (id, user_id, shared, data, files) VALUES (?,?,?,?,?)",
                     (document_id, user_id, int(data["shared"]), _encrypt_setting(json.dumps(data)), _encrypt_setting(files)))
    return document_id


def remove(user_id: int, document_id: str) -> None:
    doc = _own(user_id, document_id)
    with db() as conn:
        conn.execute("DELETE FROM documents WHERE id=?", (document_id,))
    for f in doc["files"]:
        (_folder() / f["id"]).unlink(missing_ok=True)


def _set_files(document_id: str, files: list[dict]) -> None:
    with db() as conn:
        conn.execute("UPDATE documents SET files=? WHERE id=?", (_encrypt_setting(json.dumps(files)), document_id))


def add_file(user_id: int, document_id: str, filename: str, content: bytes) -> None:
    doc = _own(user_id, document_id)
    if len(doc["files"]) >= MAX_FILES:
        raise DocumentError("Dokument może mieć najwyżej 10 plików")
    if len(content) > MAX_FILE_BYTES:
        raise DocumentError("Plik jest większy niż 20 MB")
    file_id = secrets.token_hex(16)
    _folder().mkdir(parents=True, exist_ok=True)
    (_folder() / file_id).write_bytes(_settings_cipher().encrypt(content))
    _set_files(document_id, doc["files"] + [{"id": file_id, "name": filename[:200], "size": len(content)}])


def read_file(user_id: int, document_id: str, file_id: str) -> tuple[bytes, str, str]:
    doc = next((d for d in list_for(user_id) if d["id"] == document_id), None)
    info = next((f for f in doc["files"] if f["id"] == file_id), None) if doc else None
    if not info:
        raise LookupError(file_id)
    try:
        content = _settings_cipher().decrypt((_folder() / info["id"]).read_bytes())
    except (OSError, InvalidToken):
        raise LookupError(file_id)
    return content, info["name"], mimetypes.guess_type(info["name"])[0] or "application/octet-stream"


def remove_file(user_id: int, document_id: str, file_id: str) -> None:
    files = _own(user_id, document_id)["files"]
    if not any(f["id"] == file_id for f in files):
        raise LookupError(file_id)
    _set_files(document_id, [f for f in files if f["id"] != file_id])
    (_folder() / file_id).unlink(missing_ok=True)


def forget_user(user_id: int) -> None:
    """Delete the files of an account that is being removed."""
    with db() as conn:
        rows = conn.execute("SELECT * FROM documents WHERE user_id=?", (user_id,)).fetchall()
    for row in rows:
        for f in _read(row)["files"]:
            (_folder() / f["id"]).unlink(missing_ok=True)
