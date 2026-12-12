"""Registry of optional features — the single source of truth.

The web app, the API and the phone all ask here. A module is *active* when it is
switched on, configured, and everything it requires is active too. Routes of an
inactive module answer 404, exactly like a path that does not exist.

To add a module: append it to ``MODULES`` and list the routes it owns. Data of a
switched-off module stays in the database untouched.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Callable, Optional

from fastapi import HTTPException

from . import instance
from .database import db

PREFIX = "module_"


def _ai_ready() -> bool:
    from .services.ai_providers import resolve
    try:
        resolve("main")
        return True
    except ValueError:
        return False


def _mail_ready() -> bool:
    from .services.user_service import get_smtp_settings
    cfg = get_smtp_settings()
    return bool(cfg.get("smtp_host") and cfg.get("smtp_user"))


@dataclass(frozen=True)
class Module:
    id: str
    # Paths that exist only while the module is active.
    routes: tuple[str, ...] = ()
    # Paths used to configure it: they exist as soon as it is switched on.
    config_routes: tuple[str, ...] = ()
    requires: tuple[str, ...] = ()
    # State in a new installation, before the wizard asks.
    default: bool = True
    ready: Callable[[], bool] = field(default=lambda: True)


MODULES: tuple[Module, ...] = (
    Module(
        "ai",
        routes=(
            r"/api/ai(/.*)?",
            r"/api/planner(/.*)?",
            r"/api/pool(/.*)?",
            r"/api/editor/travels/[^/]+/plan/ai/[^/]+",
            r"/api/editor/travels/[^/]+/plan-view/generate",
            r"/api/editor/travels/[^/]+/summary/generate",
        ),
        config_routes=(r"/api/settings/ai(/.*)?", r"/api/admin/ai-usage"),
        default=False,
        ready=_ai_ready,
    ),
    Module(
        "mail",
        routes=(r"/api/auth/forgot-password",),
        config_routes=(r"/api/settings/smtp(/.*)?",),
        default=False,
        ready=_mail_ready,
    ),
    Module("reminders", routes=(r"/api/reminders(/.*)?",)),
    Module("documents", routes=(r"/api/documents(/.*)?",)),
    Module("inbox", routes=(r"/api/mailbox(/.*)?",), requires=("ai",), default=False),
    Module("library", routes=(r"/api/library(/.*)?",)),
    Module("photo_upload", routes=(r"/api/editor/photos/upload(-video)?",)),
    Module("recorder", routes=(r"/api/recorder(/.*)?",)),
    Module("mobile", routes=(r"/api/app(/.*)?", r"/api/devices(/.*)?")),
)

BY_ID = {m.id: m for m in MODULES}

_ROUTES = tuple(
    (re.compile(pattern), module.id, needs_ready)
    for module in MODULES
    for patterns, needs_ready in ((module.routes, True), (module.config_routes, False))
    for pattern in patterns
)


def _key(module_id: str) -> str:
    return PREFIX + module_id


def is_enabled(module_id: str) -> bool:
    stored = instance.load().get(_key(module_id))
    return BY_ID[module_id].default if stored is None else stored == "1"


def is_active(module_id: str) -> bool:
    module = BY_ID[module_id]
    return is_enabled(module_id) and module.ready() and all(is_active(r) for r in module.requires)


def require(module_id: str) -> None:
    """For handlers that use another module only for part of their work."""
    if not is_active(module_id):
        raise HTTPException(404, "Not Found")


def set_enabled(changes: dict[str, bool]) -> None:
    unknown = set(changes) - set(BY_ID)
    if unknown:
        raise instance.InstanceError(f"Nieznany moduł: {', '.join(sorted(unknown))}")
    with db() as conn:
        for module_id, on in changes.items():
            conn.execute(
                "INSERT OR REPLACE INTO app_settings (key, value) VALUES (?,?)",
                (instance.PREFIX + _key(module_id), "1" if on else "0"),
            )
    instance.forget_cache()


def active_map() -> dict[str, bool]:
    return {m.id: is_active(m.id) for m in MODULES}


def overview() -> list[dict]:
    """For the settings screen: also says why a switched-on module is not active."""
    return [
        {
            "id": m.id,
            "enabled": is_enabled(m.id),
            "ready": m.ready(),
            "active": is_active(m.id),
            "requires": list(m.requires),
        }
        for m in MODULES
    ]


def blocked_by(path: str) -> Optional[str]:
    """Id of the module that hides this path, or None when it may be served."""
    for pattern, module_id, needs_ready in _ROUTES:
        if pattern.fullmatch(path) and not (is_active(module_id) if needs_ready else is_enabled(module_id)):
            return module_id
    return None
