"""Read-only figures for the admin panel: per-user footprint, AI spend,
an activity log stitched from timestamps already stored, and system state.

Nothing here writes; every query skips the demo account."""
import os
import platform
import shutil
import sqlite3
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from ..config import settings
from ..database import db

_STARTED_AT = time.time()

_FLAT_TABLES = ("travels", "photos", "flights", "car_trips", "other_transports", "expenses", "souvenirs", "travel_plans")


def _demo_id(conn) -> int:
    row = conn.execute("SELECT id FROM users WHERE is_demo=1 LIMIT 1").fetchone()
    return row[0] if row else -1


def _dir_size(path: Path) -> tuple[int, int]:
    """(bytes, file count) under ``path``; missing directories count as empty."""
    total = files = 0
    if not path.exists():
        return 0, 0
    for root, _, names in os.walk(path):
        for name in names:
            try:
                total += os.path.getsize(os.path.join(root, name))
                files += 1
            except OSError:
                pass
    return total, files


def _period_start() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-01")


def _upload_roots() -> dict[str, Path]:
    return {
        "images": settings.images_path / "uploads",
        "gpx": settings.data_path / "assets" / "gpx" / "uploads",
        "models3d": settings.data_path / "assets" / "models3d" / "uploads",
    }


# ── per user ────────────────────────────────────────────────────────────────

def user_stats() -> list[dict[str, Any]]:
    period = _period_start()
    with db() as conn:
        demo = _demo_id(conn)
        counts: dict[int, dict[str, int]] = {}
        for table in _FLAT_TABLES:
            extra = " AND id != 'demo-seed-version'" if table == "travels" else ""
            for uid, cnt in conn.execute(
                f"SELECT user_id, COUNT(*) FROM {table} WHERE user_id != ?{extra} GROUP BY user_id", (demo,)
            ).fetchall():
                counts.setdefault(uid, {})[table] = cnt
        countries: dict[int, int] = {
            uid: cnt for uid, cnt in conn.execute(
                """SELECT t.user_id, COUNT(DISTINCT c.value)
                   FROM travels t, json_each(t.data, '$.countries') c
                   WHERE t.user_id != ? AND t.id != 'demo-seed-version'
                   GROUP BY t.user_id""", (demo,)
            ).fetchall()
        }
        shares = dict(conn.execute(
            "SELECT user_id, COUNT(*) FROM share_tokens WHERE expires_at IS NULL OR expires_at > datetime('now') GROUP BY user_id"
        ).fetchall())
        ai_month = {r[0]: (r[1], r[2]) for r in conn.execute(
            "SELECT user_id, SUM(amount_usd), COUNT(*) FROM ai_usage WHERE period_start=? GROUP BY user_id", (period,)
        ).fetchall()}
        ai_total = {r[0]: (r[1], r[2]) for r in conn.execute(
            "SELECT user_id, SUM(amount_usd), MAX(created_at) FROM ai_usage GROUP BY user_id"
        ).fetchall()}
        last_travel = dict(conn.execute(
            """SELECT user_id, MAX(json_extract(data, '$.startDate')) FROM travels
               WHERE user_id != ? AND id != 'demo-seed-version' GROUP BY user_id""", (demo,)
        ).fetchall())
        user_ids = [r[0] for r in conn.execute("SELECT id FROM users WHERE is_demo=0").fetchall()]

    roots = _upload_roots()
    out = []
    for uid in user_ids:
        c = counts.get(uid, {})
        storage = {key: _dir_size(root / str(uid))[0] for key, root in roots.items()}
        month_usd, month_ops = ai_month.get(uid, (0.0, 0))
        total_usd, last_ai = ai_total.get(uid, (0.0, None))
        out.append({
            "userId": uid,
            "travels": c.get("travels", 0),
            "photos": c.get("photos", 0),
            "transports": c.get("flights", 0) + c.get("car_trips", 0) + c.get("other_transports", 0),
            "flights": c.get("flights", 0),
            "expenses": c.get("expenses", 0),
            "souvenirs": c.get("souvenirs", 0),
            "plans": c.get("travel_plans", 0),
            "countries": countries.get(uid, 0),
            "activeShares": shares.get(uid, 0),
            "lastTravelStart": last_travel.get(uid),
            "storageBytes": sum(storage.values()),
            "storage": storage,
            "ai": {
                "monthUsd": round(month_usd or 0, 6),
                "monthOps": month_ops or 0,
                "totalUsd": round(total_usd or 0, 6),
                "lastAt": last_ai,
            },
        })
    return out


# ── AI spend ────────────────────────────────────────────────────────────────

def ai_usage() -> dict[str, Any]:
    period = _period_start()
    with db() as conn:
        month = conn.execute(
            "SELECT COALESCE(SUM(amount_usd),0), COUNT(*) FROM ai_usage WHERE period_start=?", (period,)
        ).fetchone()
        total = conn.execute("SELECT COALESCE(SUM(amount_usd),0), COUNT(*) FROM ai_usage").fetchone()
        by_operation = conn.execute(
            """SELECT operation, COUNT(*), SUM(amount_usd) FROM ai_usage WHERE period_start=?
               GROUP BY operation ORDER BY SUM(amount_usd) DESC""", (period,)
        ).fetchall()
        by_model = conn.execute(
            """SELECT COALESCE(json_extract(metadata, '$.model'), '—') AS model, COUNT(*), SUM(amount_usd)
               FROM ai_usage WHERE period_start=? GROUP BY model ORDER BY SUM(amount_usd) DESC LIMIT 8""", (period,)
        ).fetchall()
        by_user = conn.execute(
            """SELECT u.id, u.username, COUNT(a.id), COALESCE(SUM(a.amount_usd),0)
               FROM ai_usage a JOIN users u ON u.id = a.user_id
               WHERE a.period_start=? GROUP BY u.id ORDER BY SUM(a.amount_usd) DESC""", (period,)
        ).fetchall()
        monthly = conn.execute(
            """SELECT period_start, COUNT(*), SUM(amount_usd) FROM ai_usage
               WHERE period_start >= DATE('now', 'start of month', '-11 months')
               GROUP BY period_start ORDER BY period_start"""
        ).fetchall()
        daily = conn.execute(
            """SELECT DATE(created_at) AS day, COUNT(*), SUM(amount_usd) FROM ai_usage
               WHERE created_at >= DATE('now', '-29 days') GROUP BY day ORDER BY day"""
        ).fetchall()
        recent = conn.execute(
            """SELECT a.created_at, u.username, a.operation, a.amount_usd, json_extract(a.metadata, '$.model')
               FROM ai_usage a LEFT JOIN users u ON u.id = a.user_id
               ORDER BY a.created_at DESC, a.id DESC LIMIT 40"""
        ).fetchall()
    return {
        "period": period,
        "month": {"usd": round(month[0], 6), "ops": month[1]},
        "total": {"usd": round(total[0], 6), "ops": total[1]},
        "byOperation": [{"operation": r[0], "ops": r[1], "usd": round(r[2] or 0, 6)} for r in by_operation],
        "byModel": [{"model": r[0], "ops": r[1], "usd": round(r[2] or 0, 6)} for r in by_model],
        "byUser": [{"userId": r[0], "username": r[1], "ops": r[2], "usd": round(r[3] or 0, 6)} for r in by_user],
        "monthly": [{"month": r[0][:7], "ops": r[1], "usd": round(r[2] or 0, 6)} for r in monthly],
        "daily": [{"day": r[0], "ops": r[1], "usd": round(r[2] or 0, 6)} for r in daily],
        "recent": [
            {"at": r[0], "username": r[1], "operation": r[2], "usd": round(r[3] or 0, 6), "model": r[4]}
            for r in recent
        ],
    }


# ── activity log ────────────────────────────────────────────────────────────

def activity(limit: int = 60) -> list[dict[str, Any]]:
    """Events reconstructed from the timestamps the users table and logs keep.
    Logins only show the latest one per account — no login history is stored."""
    events: list[dict[str, Any]] = []
    with db() as conn:
        users = conn.execute(
            """SELECT id, username, created_at, approved_at, activated_at, last_login_at, password_changed_at
               FROM users WHERE is_demo=0"""
        ).fetchall()
        for r in users:
            for kind, at in (("registered", r[2]), ("approved", r[3]), ("activated", r[4]),
                             ("login", r[5]), ("password", r[6])):
                if at:
                    events.append({"kind": kind, "at": at, "userId": r[0], "username": r[1]})
        for r in conn.execute(
            """SELECT a.created_at, a.user_id, u.username, a.operation, a.amount_usd
               FROM ai_usage a LEFT JOIN users u ON u.id = a.user_id
               ORDER BY a.created_at DESC LIMIT ?""", (limit,)
        ).fetchall():
            events.append({"kind": "ai", "at": r[0], "userId": r[1], "username": r[2],
                           "detail": r[3], "usd": round(r[4] or 0, 6)})
        for r in conn.execute(
            """SELECT s.created_at, s.user_id, u.username, json_extract(t.data, '$.name')
               FROM share_tokens s LEFT JOIN users u ON u.id = s.user_id
               LEFT JOIN travels t ON t.id = s.travel_id AND t.user_id = s.user_id
               ORDER BY s.created_at DESC LIMIT ?""", (limit,)
        ).fetchall():
            events.append({"kind": "share", "at": r[0], "userId": r[1], "username": r[2], "detail": r[3]})

    def _key(e: dict) -> str:
        # Mixed formats ('2026-10-01T10:00:00Z' vs '2026-10-01 10:00:00') sort the same once normalised.
        return str(e["at"]).replace(" ", "T").rstrip("Z")

    events.sort(key=_key, reverse=True)
    return events[:limit]


# ── shares ──────────────────────────────────────────────────────────────────

def shares() -> list[dict[str, Any]]:
    with db() as conn:
        rows = conn.execute(
            """SELECT s.id, s.travel_id, s.user_id, u.username, json_extract(t.data, '$.name'),
                      s.created_at, s.expires_at,
                      (s.expires_at IS NULL OR s.expires_at > datetime('now')) AS active
               FROM share_tokens s LEFT JOIN users u ON u.id = s.user_id
               LEFT JOIN travels t ON t.id = s.travel_id AND t.user_id = s.user_id
               ORDER BY s.created_at DESC"""
        ).fetchall()
    return [
        {"id": r[0], "travelId": r[1], "userId": r[2], "username": r[3], "travelName": r[4],
         "createdAt": r[5], "expiresAt": r[6], "active": bool(r[7])}
        for r in rows
    ]


# ── content ─────────────────────────────────────────────────────────────────

def content_extras() -> dict[str, Any]:
    with db() as conn:
        demo = _demo_id(conn)
        base = "FROM travels WHERE user_id != ? AND id != 'demo-seed-version'"
        by_year = conn.execute(
            f"""SELECT substr(json_extract(data, '$.startDate'), 1, 4) AS y, COUNT(*) {base}
                AND json_extract(data, '$.startDate') IS NOT NULL GROUP BY y ORDER BY y""", (demo,)
        ).fetchall()
        top_countries = conn.execute(
            """SELECT c.value, COUNT(*) FROM travels t, json_each(t.data, '$.countries') c
               WHERE t.user_id != ? AND t.id != 'demo-seed-version'
               GROUP BY c.value ORDER BY COUNT(*) DESC LIMIT 12""", (demo,)
        ).fetchall()
        countries = conn.execute(
            """SELECT COUNT(DISTINCT c.value) FROM travels t, json_each(t.data, '$.countries') c
               WHERE t.user_id != ? AND t.id != 'demo-seed-version'""", (demo,)
        ).fetchone()[0]
        accommodations = conn.execute(
            f"SELECT COALESCE(SUM(json_array_length(data, '$.accommodation')), 0) {base}", (demo,)
        ).fetchone()[0]
        with_summary = conn.execute(
            f"SELECT COUNT(*) {base} AND json_extract(data, '$.summary') IS NOT NULL", (demo,)
        ).fetchone()[0]
        souvenirs = conn.execute("SELECT COUNT(*) FROM souvenirs WHERE user_id != ?", (demo,)).fetchone()[0]
        plans = conn.execute("SELECT COUNT(*) FROM travel_plans WHERE user_id != ?", (demo,)).fetchone()[0]
        photos_unassigned = conn.execute(
            "SELECT COUNT(*) FROM photos WHERE user_id != ? AND (travel_id IS NULL OR travel_id = '')", (demo,)
        ).fetchone()[0]
        recent_travels = conn.execute(
            f"""SELECT t.id, json_extract(t.data, '$.name'), json_extract(t.data, '$.startDate'),
                       json_extract(t.data, '$.endDate'), u.username
                FROM travels t JOIN users u ON u.id = t.user_id
                WHERE t.user_id != ? AND t.id != 'demo-seed-version'
                ORDER BY json_extract(t.data, '$.startDate') DESC LIMIT 8""", (demo,)
        ).fetchall()
    return {
        "byYear": [{"year": r[0], "count": r[1]} for r in by_year if r[0]],
        "topCountries": [{"country": r[0], "count": r[1]} for r in top_countries],
        "countries": countries,
        "accommodations": accommodations,
        "withSummary": with_summary,
        "souvenirs": souvenirs,
        "plans": plans,
        "photosUnassigned": photos_unassigned,
        "recentTravels": [
            {"id": r[0], "name": r[1], "startDate": r[2], "endDate": r[3], "username": r[4]}
            for r in recent_travels
        ],
    }


# ── system ──────────────────────────────────────────────────────────────────

# What the files on disk are, by where they live and what they are. The first
# matching rule wins; the order of STORAGE_AREAS is the order of the table.
STORAGE_AREAS = (
    ("photos", "Zdjęcia z podróży"),
    ("stays", "Zdjęcia noclegów"),
    ("souvenirs", "Pamiątki"),
    ("tickets", "Bilety i dokumenty"),
    ("timeline", "Załączniki osi czasu"),
    ("thumbs", "Miniatury"),
    ("gpx", "Ślady GPX"),
    ("csv", "Loty i importy CSV"),
    ("models3d", "Modele 3D"),
    ("apk", "Aplikacja Android"),
    ("other", "Pozostałe pliki"),
)
_DOC_EXTS = {".pdf", ".doc", ".docx", ".pkpass", ".eml", ".txt", ".html", ".htm"}


def _area_of(rel: str, ext: str) -> str:
    parts = rel.lower().split("/")
    if ".thumbnails" in parts or "thumbnails" in parts:
        return "thumbs"
    if ext == ".gpx" or "gpx" in parts or "brouter" in parts:
        return "gpx"
    if ext == ".csv" or any(p.startswith("loty") or "fr24" in p for p in parts):
        return "csv"
    if ext in (".glb", ".gltf") or "models3d" in parts:
        return "models3d"
    if ext == ".apk" or "app_release" in parts:
        return "apk"
    if "tickets" in parts or "attachments" in parts or ext in _DOC_EXTS:
        return "tickets"
    if "souvenirs" in parts:
        return "souvenirs"
    if any(p.startswith("accom") for p in parts):
        return "stays"
    if "timeline" in parts:
        return "timeline"
    if "photos" in parts or "days" in parts or "travels" in parts:
        return "photos"
    return "other"


def storage_areas() -> list[dict[str, Any]]:
    """Every file the application keeps (uploads, media, tracks, imports, the
    APK), sorted into areas by place and type. Code and the database are not
    walked here; a file is counted once even when roots overlap."""
    from ..api.app_release import _release_dir

    roots = [settings.images_path, settings.data_path / "assets", settings.data_path / "data", _release_dir()]
    sizes = {key: [0, 0] for key, _ in STORAGE_AREAS}
    seen: set[str] = set()
    db_files = {str(settings.db_path), f"{settings.db_path}-wal", f"{settings.db_path}-shm"}
    for root in roots:
        if not root.exists():
            continue
        for dirpath, _, names in os.walk(root):
            for name in names:
                full = os.path.join(dirpath, name)
                real = os.path.realpath(full)
                if real in seen or full in db_files or name.endswith((".db", ".db-wal", ".db-shm", ".pyc", ".py")):
                    continue
                seen.add(real)
                try:
                    size = os.path.getsize(full)
                except OSError:
                    continue
                rel = os.path.relpath(full, root).replace(os.sep, "/")
                if root == _release_dir():
                    rel = f"app_release/{rel}"
                area = sizes[_area_of(rel, os.path.splitext(name)[1].lower())]
                area[0] += size
                area[1] += 1
    return [{"key": key, "label": label, "bytes": sizes[key][0], "files": sizes[key][1]}
            for key, label in STORAGE_AREAS if sizes[key][1] or key in ("photos", "tickets", "gpx")]


def _file_size(path: Path) -> int:
    try:
        return path.stat().st_size
    except OSError:
        return 0


def system_info() -> dict[str, Any]:
    from .email_service import smtp_configured
    from .user_service import get_ai_settings

    db_path = settings.db_path
    t0 = time.monotonic()
    with db() as conn:
        tables = {}
        for (name,) in conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
        ).fetchall():
            tables[name] = conn.execute(f'SELECT COUNT(*) FROM "{name}"').fetchone()[0]
        journal = conn.execute("PRAGMA journal_mode").fetchone()[0]
        page_size = conn.execute("PRAGMA page_size").fetchone()[0]
        free_pages = conn.execute("PRAGMA freelist_count").fetchone()[0]
        cache = conn.execute(
            """SELECT substr(key, 1, instr(key, ':') - 1) AS source, COUNT(*), MIN(fetched_at), MAX(fetched_at),
                      SUM(length(value))
               FROM external_cache GROUP BY source ORDER BY COUNT(*) DESC"""
        ).fetchall()
    query_ms = round((time.monotonic() - t0) * 1000, 1)

    ai_cfg = get_ai_settings(mask_secret=True)
    db_bytes = _file_size(db_path) + _file_size(Path(f"{db_path}-wal")) + _file_size(Path(f"{db_path}-shm"))
    storage = [{"key": "db", "label": "Baza SQLite", "bytes": db_bytes, "files": None}] + storage_areas()

    try:
        usage = shutil.disk_usage(settings.data_path)
        disk = {"total": usage.total, "used": usage.used, "free": usage.free}
    except OSError:
        disk = None

    return {
        "app": {"version": "2.0.0", "baseUrl": settings.app_base_url, "uptimeSeconds": int(time.time() - _STARTED_AT),
                "startedAt": datetime.fromtimestamp(_STARTED_AT, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")},
        "runtime": {"python": sys.version.split()[0], "sqlite": sqlite3.sqlite_version,
                    "platform": f"{platform.system()} {platform.release()}"},
        "database": {"sizeBytes": _file_size(db_path), "walBytes": _file_size(Path(f"{db_path}-wal")),
                     "journalMode": journal, "freeBytes": free_pages * page_size, "queryMs": query_ms,
                     "tables": tables},
        "storage": storage,
        "disk": disk,
        "cache": [
            {"source": r[0] or "inne", "entries": r[1], "oldest": r[2], "newest": r[3], "bytes": r[4] or 0}
            for r in cache
        ],
        "integrations": {
            "smtp": smtp_configured(),
            # "openrouter" = the main AI slot is usable, whichever provider it uses.
            "openrouter": _main_ai_ready(),
            "openrouterModel": ai_cfg.get("ai_openrouter_model") or None,
            "sentry": bool(settings.sentry_dsn),
            "brouter": settings.brouter_url,
        },
    }


def _main_ai_ready() -> bool:
    from .ai_providers import resolve
    try:
        resolve("main")
        return True
    except ValueError:
        return False
