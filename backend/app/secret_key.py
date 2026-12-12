"""The instance secret: signs sessions and encrypts stored passwords and API keys."""
import os
import secrets
from pathlib import Path


def load_or_create(path: Path) -> str:
    """Read the key generated on the first start, or generate it now.

    Losing this file logs everyone out and makes stored passwords unreadable, so
    it belongs in every backup next to the database.
    """
    if path.is_file():
        value = path.read_text(encoding="utf-8").strip()
        if len(value) >= 32:
            return value
        raise RuntimeError(f"Plik klucza {path} jest uszkodzony. Odtwórz go z kopii zapasowej.")
    path.parent.mkdir(parents=True, exist_ok=True)
    value = secrets.token_hex(32)
    try:
        handle = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        return load_or_create(path)
    with os.fdopen(handle, "w", encoding="utf-8") as file:
        file.write(value + "\n")
    return value
