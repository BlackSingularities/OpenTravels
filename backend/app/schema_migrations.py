"""Numbered, one-way database migrations.

The version lives in ``schema_migrations``. Before the first pending migration
touches an existing database, an integrity-checked copy is written to
``<data>/backups``. Every migration runs in its own transaction; a failure rolls
it back and stops the start-up, so the app never runs on a half-migrated file.

To change the schema: append ``Migration(next_number, "name", function)`` to
``MIGRATIONS``. Never edit or renumber a migration that has been released.
"""
from __future__ import annotations

import logging
import sqlite3
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable, Optional, Sequence

logger = logging.getLogger(__name__)

KEEP_BACKUPS = 5


class MigrationError(RuntimeError):
    """The database could not be brought to the version this build expects."""


@dataclass(frozen=True)
class Migration:
    version: int
    name: str
    apply: Callable[[sqlite3.Connection], None]


def add_column(conn: sqlite3.Connection, table: str, column: str, definition: str) -> None:
    """Add a column unless it is already there."""
    existing = {row[1] for row in conn.execute(f"PRAGMA table_info({table})")}
    if column not in existing:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")


def _legacy_columns(conn: sqlite3.Connection) -> None:
    """Columns that used to be added by unconditional ALTERs on every start."""
    for column, definition in (
        ("is_demo", "INTEGER NOT NULL DEFAULT 0"),
        ("data_owner_user_id", "INTEGER REFERENCES users(id)"),
        ("plan_tier", "TEXT NOT NULL DEFAULT 'free'"),
        ("ai_limit_override_usd", "REAL"),
        ("subscription_started_at", "TEXT"),
        ("activation_token_expires_at", "TEXT"),
        ("reset_token", "TEXT"),
        ("reset_token_expires_at", "TEXT"),
        ("password_changed_at", "TEXT"),
        ("last_login_at", "TEXT"),
        ("token_version", "INTEGER NOT NULL DEFAULT 0"),
    ):
        add_column(conn, "users", column, definition)
    # rows indexed by an older rule set are re-read on the next scan
    add_column(conn, "library_items", "index_rev", "INTEGER NOT NULL DEFAULT 0")
    # wall time at the place (taken_at stays the camera's home time)
    add_column(conn, "library_items", "local_at", "TEXT")
    add_column(conn, "library_items", "local_tz", "TEXT")


def _self_hosted(conn: sqlite3.Connection) -> None:
    """Remove the demo account and describe an installation older than the wizard.

    The columns of paid plans and the table of public links stay for one release,
    unused, so nothing is lost while the new version proves itself.
    """
    demo = [row[0] for row in conn.execute("SELECT id FROM users WHERE is_demo=1")]
    tables = [row[0] for row in conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite%'"
    )]
    for user_id in demo:
        conn.execute("UPDATE users SET data_owner_user_id=NULL WHERE data_owner_user_id=?", (user_id,))
        for table in tables:
            if any(row[1] == "user_id" for row in conn.execute(f"PRAGMA table_info({table})")):
                conn.execute(f"DELETE FROM {table} WHERE user_id=?", (user_id,))
        conn.execute("DELETE FROM users WHERE id=?", (user_id,))

    if not conn.execute("SELECT 1 FROM users WHERE is_admin=1").fetchone():
        return  # nothing set up yet: the wizard will ask
    accounts = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
    shared = conn.execute("SELECT 1 FROM users WHERE data_owner_user_id IS NOT NULL").fetchone()
    described = {
        "instance_setup_done": "1",
        "instance_mode": "solo" if accounts == 1 else "household" if shared else "independent",
        # Such an installation has its own backup routine or chose to have none;
        # the administrator can turn this one on.
        "instance_backup_daily": "0",
        **{f"instance_module_{m}": "1" for m in ("ai", "mail", "library", "photo_upload", "recorder", "mobile")},
    }
    for key, value in described.items():
        conn.execute("INSERT OR IGNORE INTO app_settings (key, value) VALUES (?,?)", (key, value))


def _video_duration(conn: sqlite3.Connection) -> None:
    """Length of library videos in seconds, read with their other metadata."""
    add_column(conn, "library_items", "duration", "REAL")


MIGRATIONS: Sequence[Migration] = (
    Migration(1, "legacy_columns", _legacy_columns),
    Migration(2, "self_hosted", _self_hosted),
    Migration(3, "video_duration", _video_duration),
)


def current_version(conn: sqlite3.Connection) -> int:
    exists = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_migrations'"
    ).fetchone()
    if not exists:
        return 0
    return int(conn.execute("SELECT COALESCE(MAX(version), 0) FROM schema_migrations").fetchone()[0])


def backup_database(db_path: Path, label: str, keep: int = KEEP_BACKUPS) -> Path:
    """Consistent copy of a live database (WAL included), verified before use."""
    folder = db_path.parent / "backups"
    folder.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    target = folder / f"{db_path.stem}-{stamp}-{label}.db"
    source = sqlite3.connect(str(db_path))
    copy = sqlite3.connect(str(target))
    try:
        source.backup(copy)
        copy.execute("PRAGMA journal_mode=DELETE")
        state = copy.execute("PRAGMA integrity_check").fetchone()[0]
    finally:
        copy.close()
        source.close()
    if state != "ok":
        target.unlink(missing_ok=True)
        raise MigrationError(f"Kopia bazy przed migracją jest uszkodzona: {state}")
    target.chmod(0o600)
    family = "before-v*" if label.startswith("before-v") else label
    for old in sorted(folder.glob(f"{db_path.stem}-*-{family}.db"))[:-keep]:
        old.unlink(missing_ok=True)
    return target


def migrate(db_path: Path, fresh: bool = False,
            migrations: Optional[Sequence[Migration]] = None) -> list[int]:
    """Apply pending migrations in order and return their numbers.

    ``fresh`` marks a database created a moment ago: there is nothing to back up.
    """
    steps = sorted(MIGRATIONS if migrations is None else migrations, key=lambda m: m.version)
    latest = steps[-1].version if steps else 0
    conn = sqlite3.connect(str(db_path), isolation_level=None)
    conn.row_factory = sqlite3.Row
    try:
        version = current_version(conn)
        if version > latest:
            raise MigrationError(
                f"Baza ma wersję {version}, a ta wersja aplikacji obsługuje najwyżej {latest}. "
                "Zainstaluj nowszą wersję aplikacji albo odtwórz kopię z katalogu backups."
            )
        pending = [m for m in steps if m.version > version]
        if not pending:
            return []
        if not fresh:
            saved = backup_database(db_path, f"before-v{latest}")
            logger.info("Database backup before migration: %s", saved)
        conn.execute(
            "CREATE TABLE IF NOT EXISTS schema_migrations ("
            "version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)"
        )
        for step in pending:
            conn.execute("BEGIN IMMEDIATE")
            try:
                step.apply(conn)
                conn.execute(
                    "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?,?,?)",
                    (step.version, step.name, datetime.now(timezone.utc).isoformat(timespec="seconds")),
                )
                conn.execute("COMMIT")
            except Exception as exc:
                conn.execute("ROLLBACK")
                raise MigrationError(f"Migracja {step.version} ({step.name}) nie powiodła się: {exc}") from exc
            logger.info("Migration %d (%s) applied", step.version, step.name)
        return [m.version for m in pending]
    finally:
        conn.close()
