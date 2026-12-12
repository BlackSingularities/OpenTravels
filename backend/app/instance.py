"""Settings of this installation, chosen in the first-run wizard.

They live in ``app_settings`` under ``instance_*`` and are cached in the process
(the app runs as a single worker); every write goes through :func:`save`.
"""
from __future__ import annotations

import ipaddress
import re
from threading import Lock
from typing import Any, Optional
from urllib.parse import urlsplit
from zoneinfo import available_timezones

from .config import settings
from .database import db

PREFIX = "instance_"

MODES = ("solo", "household", "independent")
ACCESS = ("lan", "vpn", "internet")
LANGUAGES = ("pl", "en")

# "setup_done" turns true at the last wizard step, or in the migration of an
# installation that existed before the wizard.
DEFAULTS: dict[str, str] = {
    "setup_done": "0",
    "mode": "solo",
    "access": "lan",
    "base_url": "",
    "language": "pl",
    "currency": "PLN",
    "timezone": "Europe/Warsaw",
    "backup_daily": "1",
    "backup_keep": "14",
    "update_check": "1",
}

_lock = Lock()
_cache: Optional[dict[str, str]] = None


class InstanceError(ValueError):
    """A setting the user has to correct."""


def load() -> dict[str, str]:
    global _cache
    with _lock:
        if _cache is None:
            with db() as conn:
                rows = conn.execute("SELECT key, value FROM app_settings WHERE key LIKE 'instance\\_%' ESCAPE '\\'").fetchall()
            _cache = {**DEFAULTS, **{r["key"][len(PREFIX):]: r["value"] for r in rows}}
        return _cache


def forget_cache() -> None:
    global _cache
    with _lock:
        _cache = None


def get(key: str) -> str:
    return load()[key]


def flag(key: str) -> bool:
    return load().get(key) == "1"


def save(values: dict[str, Any]) -> None:
    clean = {k: _clean(k, v) for k, v in values.items()}
    with db() as conn:
        for key, value in clean.items():
            conn.execute("INSERT OR REPLACE INTO app_settings (key, value) VALUES (?,?)", (PREFIX + key, value))
    forget_cache()


def _choice(value: Any, allowed: tuple[str, ...], message: str) -> str:
    if value not in allowed:
        raise InstanceError(message)
    return value


def _clean(key: str, value: Any) -> str:
    if key == "mode":
        return _choice(value, MODES, "Nieznany sposób korzystania")
    if key == "access":
        return _choice(value, ACCESS, "Nieznany rodzaj dostępu")
    if key == "language":
        return _choice(value, LANGUAGES, "Nieznany język")
    if key == "currency":
        code = str(value or "").upper().strip()
        if not re.fullmatch(r"[A-Z]{3}", code):
            raise InstanceError("Waluta to trzyliterowy kod, np. PLN albo EUR")
        return code
    if key == "timezone":
        if value not in available_timezones():
            raise InstanceError("Nieznana strefa czasowa")
        return value
    if key == "base_url":
        return str(value or "").strip().rstrip("/")
    if key == "backup_keep":
        keep = int(value)
        if not 1 <= keep <= 90:
            raise InstanceError("Liczba kopii musi być od 1 do 90")
        return str(keep)
    if isinstance(value, bool):
        return "1" if value else "0"
    raise KeyError(key)


def base_url() -> str:
    """Address used in links: the one from the wizard, else APP_BASE_URL."""
    return load()["base_url"] or settings.app_base_url


def main_currency() -> str:
    """Currency every amount is summed in. ``pricePln`` keeps its old name but holds this currency."""
    return load()["currency"]


def home_timezone() -> str:
    """Zone the cameras at home are set to; also the zone outside any trip."""
    return load()["timezone"]


def is_private_host(host: str) -> bool:
    """True for addresses that cannot be reached from the internet."""
    host = host.lower().strip("[]")
    try:
        return not ipaddress.ip_address(host).is_global
    except ValueError:
        pass
    return "." not in host or host.endswith((".local", ".lan", ".home", ".internal", ".arpa", ".localhost", ".test"))


def check_address(access: str, url: str) -> None:
    """Refuse an address that does not fit the chosen kind of access."""
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname or parts.query or parts.fragment:
        raise InstanceError("Podaj pełny adres, np. https://podroze.example.com")
    if access != "internet":
        return
    if parts.scheme != "https":
        raise InstanceError("Dostęp z internetu wymaga adresu https://")
    if is_private_host(parts.hostname):
        raise InstanceError("Ten adres działa tylko w sieci domowej. Podaj publiczną domenę albo wybierz inny dostęp.")


def password_minimum(access: str) -> int:
    return 10 if access == "internet" else 6


def min_password_length() -> int:
    return password_minimum(get("access"))


def login_limit() -> str:
    return "5/minute;30/hour" if get("access") == "internet" else "10/minute"


def registration() -> str:
    return {"solo": "closed", "household": "invite", "independent": "open"}[get("mode")]
