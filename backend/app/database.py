import json
import sqlite3
from contextlib import contextmanager
from .config import settings


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(str(settings.db_path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


@contextmanager
def db():
    conn = get_connection()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    username TEXT UNIQUE NOT NULL,
    hashed_password TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 0,
    is_approved INTEGER NOT NULL DEFAULT 0,
    is_admin INTEGER NOT NULL DEFAULT 0,
    data_owner_user_id INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
    approved_at TEXT,
    activated_at TEXT,
    activation_token TEXT,
    approval_token TEXT
);

CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    period_start TEXT NOT NULL,
    amount_usd REAL NOT NULL DEFAULT 0,
    operation TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
    metadata TEXT
);

CREATE TABLE IF NOT EXISTS travels (
    id TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    data TEXT NOT NULL,
    PRIMARY KEY (id, user_id)
);

CREATE TABLE IF NOT EXISTS flights (
    id TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    travel_id TEXT,
    data TEXT NOT NULL,
    PRIMARY KEY (id, user_id)
);

CREATE TABLE IF NOT EXISTS car_trips (
    id TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    travel_id TEXT,
    data TEXT NOT NULL,
    PRIMARY KEY (id, user_id)
);

CREATE TABLE IF NOT EXISTS other_transports (
    id TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    travel_id TEXT,
    data TEXT NOT NULL,
    PRIMARY KEY (id, user_id)
);

CREATE TABLE IF NOT EXISTS photos (
    id TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    travel_id TEXT,
    data TEXT NOT NULL,
    PRIMARY KEY (id, user_id)
);

CREATE TABLE IF NOT EXISTS souvenirs (
    id TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    travel_id TEXT,
    data TEXT NOT NULL,
    PRIMARY KEY (id, user_id)
);

-- Unified "Wydatki" table for activities + purchases (data.kind: "activity"|"purchase").
-- Flights/car trips/other transport/accommodation stay in their own tables and are
-- still folded into the aggregated expenses view at request time (expense_aggregator.py).
CREATE TABLE IF NOT EXISTS expenses (
    id TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    travel_id TEXT,
    data TEXT NOT NULL,
    PRIMARY KEY (id, user_id)
);

-- Generated trip proposals ("Generator planów"). Same JSON-blob shape as the
-- rest of the model; a plan stays a plan until the user converts selected
-- pieces of it into a real travel.
CREATE TABLE IF NOT EXISTS travel_plans (
    id TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    data TEXT NOT NULL,
    PRIMARY KEY (id, user_id)
);

-- Responses from free third-party APIs (Open-Meteo, REST Countries, Wikipedia,
-- Wikivoyage, Overpass). Shared across users; `fetched_at` drives per-source TTL.
CREATE TABLE IF NOT EXISTS external_cache (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    fetched_at TEXT NOT NULL
);

-- GPS recordings from the Android "Rejestrator". The JSON blob holds the
-- metadata, voice-note transcripts, attached photo ids and the analysis draft;
-- raw fixes live in recording_points (one row per fix — a day of logging is
-- thousands of rows, far too many for a blob that is rewritten on every edit).
CREATE TABLE IF NOT EXISTS recordings (
    id TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    travel_id TEXT,
    data TEXT NOT NULL,
    PRIMARY KEY (id, user_id)
);

-- src: 'device' (phone GPS), 'gpx' / 'csv' (imported track replacing a window).
-- (user_id, recording_id, t) is unique so a re-sent upload batch is a no-op.
CREATE TABLE IF NOT EXISTS recording_points (
    user_id INTEGER NOT NULL,
    recording_id TEXT NOT NULL,
    t REAL NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    acc REAL,
    alt REAL,
    spd REAL,
    tz_offset INTEGER,
    src TEXT NOT NULL DEFAULT 'device',
    PRIMARY KEY (user_id, recording_id, t)
);

-- Photo library linked from the NAS. Nothing is copied — not even previews: a
-- row is a pointer to a file on the mounted share plus what we read once (the
-- date from its folder, the camera, GPS when the file has it).
-- `gps_source`/`travel_locked` mark values a human set by hand, so a rescan
-- refreshes the file facts without throwing those away.
CREATE TABLE IF NOT EXISTS library_folders (
    id TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    path TEXT NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
    last_scan_at TEXT,
    PRIMARY KEY (id, user_id)
);

CREATE TABLE IF NOT EXISTS library_remotes (
    folder_id TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    secret TEXT NOT NULL,
    trusted INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (folder_id, user_id)
);

CREATE TABLE IF NOT EXISTS library_prefs (
    user_id INTEGER PRIMARY KEY REFERENCES users(id),
    schedule TEXT NOT NULL DEFAULT 'manual'
);

CREATE TABLE IF NOT EXISTS library_items (
    id TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    folder_id TEXT NOT NULL,
    path TEXT NOT NULL,
    rel_path TEXT NOT NULL,
    filename TEXT NOT NULL,
    media_type TEXT NOT NULL DEFAULT 'photo',
    camera TEXT,
    taken_at TEXT,
    date_source TEXT,
    local_at TEXT,
    local_tz TEXT,
    lat REAL,
    lon REAL,
    gps_source TEXT,
    location TEXT,
    width INTEGER,
    height INTEGER,
    size INTEGER NOT NULL DEFAULT 0,
    mtime REAL NOT NULL DEFAULT 0,
    travel_id TEXT,
    travel_locked INTEGER NOT NULL DEFAULT 0,
    favorite INTEGER NOT NULL DEFAULT 0,
    hidden INTEGER NOT NULL DEFAULT 0,
    missing INTEGER NOT NULL DEFAULT 0,
    index_rev INTEGER NOT NULL DEFAULT 0,
    scanned_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
    PRIMARY KEY (id, user_id)
);

-- Invitations to a household; the token itself is never stored.
CREATE TABLE IF NOT EXISTS invites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT UNIQUE NOT NULL,
    owner_user_id INTEGER NOT NULL REFERENCES users(id),
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
    expires_at TEXT NOT NULL,
    used_at TEXT
);

-- Phones connected to this server and the codes that connect them.
CREATE TABLE IF NOT EXISTS devices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    key_hash TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    app_version TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
    last_seen_at TEXT
);
CREATE TABLE IF NOT EXISTS pairing_codes (
    code_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    expires_at TEXT NOT NULL
);

-- Proposed changes waiting for approval (services/pool_service.py). `pool` is a
-- travel id, or "new-…" for a trip that does not exist yet.
CREATE TABLE IF NOT EXISTS change_sources (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    pool TEXT NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    sender TEXT NOT NULL DEFAULT '',
    received_at TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE TABLE IF NOT EXISTS change_items (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    pool TEXT NOT NULL,
    source_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_change_items_pool ON change_items (user_id, status, pool);

-- Accepted operations with what they changed, so they can be undone.
CREATE TABLE IF NOT EXISTS change_batches (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    travel_id TEXT NOT NULL,
    pool TEXT NOT NULL,
    title TEXT NOT NULL,
    items TEXT NOT NULL,
    undo TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
    undone_at TEXT
);

-- Conversations with the Assistant (services/assistant_service.py): the JSON blob
-- holds the messages, each with what it proposed and what became of it.
CREATE TABLE IF NOT EXISTS assistant_threads (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    title TEXT NOT NULL DEFAULT '',
    travel_id TEXT,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_assistant_threads_user ON assistant_threads (user_id, updated_at);

-- Mailboxes with forwarded bookings (services/mailbox_service.py), one per account.
CREATE TABLE IF NOT EXISTS mailboxes (
    user_id INTEGER PRIMARY KEY REFERENCES users(id),
    data TEXT NOT NULL,
    checked_at TEXT,
    error TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS mail_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    message_key TEXT NOT NULL,
    subject TEXT NOT NULL,
    sender TEXT NOT NULL,
    received_at TEXT NOT NULL,
    status TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    items INTEGER NOT NULL DEFAULT 0,
    attempts INTEGER NOT NULL DEFAULT 0,
    UNIQUE (user_id, message_key)
);

-- Reminders are computed (services/reminder_service.py); only the settings, the
-- person's decisions and what was already sent are stored.
CREATE TABLE IF NOT EXISTS reminder_prefs (
    user_id INTEGER PRIMARY KEY REFERENCES users(id),
    data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reminder_states (
    user_id INTEGER NOT NULL REFERENCES users(id),
    id TEXT NOT NULL,
    sig TEXT NOT NULL,
    status TEXT NOT NULL,
    snoozed_until TEXT,
    sent TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, id)
);

-- Travel documents; `data` and `files` are encrypted (services/document_service.py).
CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    shared INTEGER NOT NULL DEFAULT 0,
    data TEXT NOT NULL,
    files TEXT NOT NULL
);

-- DataService filters every flat table by user_id (and often travel_id) on
-- every request; the composite PK (id, user_id) has user_id as a trailing
-- column so it can't serve those lookups. Without these, every query is a
-- full table scan.
CREATE INDEX IF NOT EXISTS idx_travels_user ON travels(user_id);
CREATE INDEX IF NOT EXISTS idx_flights_user_travel ON flights(user_id, travel_id);
CREATE INDEX IF NOT EXISTS idx_car_trips_user_travel ON car_trips(user_id, travel_id);
CREATE INDEX IF NOT EXISTS idx_other_transports_user_travel ON other_transports(user_id, travel_id);
CREATE INDEX IF NOT EXISTS idx_photos_user_travel ON photos(user_id, travel_id);
CREATE INDEX IF NOT EXISTS idx_souvenirs_user_travel ON souvenirs(user_id, travel_id);
CREATE INDEX IF NOT EXISTS idx_expenses_user_travel ON expenses(user_id, travel_id);
CREATE INDEX IF NOT EXISTS idx_travel_plans_user ON travel_plans(user_id);
CREATE INDEX IF NOT EXISTS idx_recordings_user ON recordings(user_id);
CREATE INDEX IF NOT EXISTS idx_ai_usage_user_period ON ai_usage(user_id, period_start);
CREATE INDEX IF NOT EXISTS idx_library_items_user_date ON library_items(user_id, taken_at);
CREATE INDEX IF NOT EXISTS idx_library_items_user_travel ON library_items(user_id, travel_id);
CREATE INDEX IF NOT EXISTS idx_library_items_folder ON library_items(user_id, folder_id);
"""


def init_db() -> None:
    from .schema_migrations import migrate

    settings.db_path.parent.mkdir(parents=True, exist_ok=True)
    fresh = not settings.db_path.exists()
    with db() as conn:
        conn.executescript(SCHEMA)
    if fresh:
        settings.db_path.chmod(0o600)
    migrate(settings.db_path, fresh=fresh)
    with db() as conn:
        # Domain migration: travel authorizations are purchases of type "Wiza".
        # The legacy table name stays unchanged for API/backward compatibility.
        for row in conn.execute("SELECT id, user_id, data FROM souvenirs").fetchall():
            try:
                item = json.loads(row["data"])
            except (TypeError, json.JSONDecodeError):
                continue
            name = str(item.get("name") or "").casefold().strip()
            if name in {"eta kanada", "esta usa"} and item.get("type") != "Wiza":
                item["type"] = "Wiza"
                conn.execute(
                    "UPDATE souvenirs SET data=? WHERE id=? AND user_id=?",
                    (json.dumps(item, ensure_ascii=False), row["id"], row["user_id"]),
                )
        _strip_stored_media_signatures(conn)


def _strip_stored_media_signatures(conn) -> None:
    """Remove short-lived ``?expires=…&sig=…`` pairs from stored JSON blobs.

    Media signatures expire after an hour and are re-minted on every read, so a
    persisted one only ever turns into a 403. Uploads used to store the signed
    URL and edit forms round-tripped signed paths back into their payloads; this
    cleans up what is already in the database. Idempotent — rows without a
    signature are skipped without a write.
    """
    from .services.media_security import strip_media_signatures_deep

    for table in ("travels", "photos", "expenses", "flights", "car_trips", "other_transports", "souvenirs"):
        try:
            rows = conn.execute(f"SELECT id, user_id, data FROM {table}").fetchall()
        except Exception:
            continue
        for row in rows:
            raw = row["data"]
            if not raw or ("sig=" not in raw and "expires=" not in raw):
                continue
            try:
                item = json.loads(raw)
            except (TypeError, json.JSONDecodeError):
                continue
            cleaned = json.dumps(strip_media_signatures_deep(item), ensure_ascii=False)
            if cleaned != raw:
                conn.execute(
                    f"UPDATE {table} SET data=? WHERE id=? AND user_id=?",
                    (cleaned, row["id"], row["user_id"]),
                )
