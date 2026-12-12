"""Daily copy of the database kept next to it.

It protects against a bad change, not against a lost disk: photos and tracks are
not copied, and the copies live in the same data folder.
"""
import asyncio
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path

from .. import instance
from ..config import settings
from ..schema_migrations import backup_database

logger = logging.getLogger(__name__)

LABEL = "daily"
_CHECK_EVERY_SECONDS = 60 * 60


def _folder() -> Path:
    return settings.db_path.parent / "backups"


def list_backups() -> list[dict]:
    files = sorted(_folder().glob("*.db"), key=lambda p: p.stat().st_mtime, reverse=True) if _folder().is_dir() else []
    return [
        {
            "name": p.name,
            "kind": "daily" if p.stem.endswith(f"-{LABEL}") else "migration",
            "sizeBytes": p.stat().st_size,
            "createdAt": datetime.fromtimestamp(p.stat().st_mtime, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        }
        for p in files
    ]


def run_now() -> str:
    return backup_database(settings.db_path, LABEL, keep=int(instance.get("backup_keep"))).name


def run_if_due() -> bool:
    if not instance.flag("backup_daily"):
        return False
    daily = [b for b in list_backups() if b["kind"] == "daily"]
    if daily:
        last = datetime.strptime(daily[0]["createdAt"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) - last < timedelta(hours=23):
            return False
    run_now()
    return True


async def loop() -> None:
    await asyncio.sleep(120)
    while True:
        try:
            if await asyncio.to_thread(run_if_due):
                logger.info("Daily database backup written")
        except Exception as exc:
            logger.warning("Daily database backup failed: %s", exc)
        await asyncio.sleep(_CHECK_EVERY_SECONDS)
