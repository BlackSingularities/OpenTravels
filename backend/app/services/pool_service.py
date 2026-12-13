"""Pending changes: proposals that wait for a person before they touch a trip.

Every proposal belongs to a *pool*. The pool of an existing trip is named by the
trip id, so a trip can never have two; a trip that does not exist yet gets an id
starting with ``new-``. A later message adds to the same pool: the model sees
what already waits and may replace it.

Accepting is one operation. What it changed is kept, so it can be undone as long
as nobody edited the same fields afterwards.
"""
import hashlib
import json
import logging
import shutil
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from ..config import settings
from ..database import db
from . import ai_editor_service as editor
from . import app_schema
from .data_service import get_data_service
from .user_service import _now_iso

log = logging.getLogger(__name__)

NEW_PREFIX = "new-"
ROW_TABLES = ("flights", "car_trips", "other_transports", "photos", "souvenirs", "expenses")
TABLE_OF = {
    "flight": "flights", "carTrip": "car_trips", "otherTransport": "other_transports",
    "timeline": "expenses", "souvenir": "expenses", "photo": "photos",
}
# Sections there is only one of, so a proposal needs no target id.
SINGLE = ("travel", "summary")
# Recomputed by the server at any time, so a difference in them is nobody's edit.
COMPUTED = {"pricePln", "currencyConversion", "currencyConversions", "tripCostPln", "fuelCostPln"}
# How long an accepted operation can be undone and uploaded files are kept.
KEEP_DAYS = 30


class PoolError(ValueError):
    """Wrong request; the message is for the user."""


class PoolConflict(PoolError):
    """The trip changed in the meantime."""


def is_new(pool: str) -> bool:
    return pool.startswith(NEW_PREFIX)


# ── storing proposals ─────────────────────────────────────────────────────────

def _changed_only(change: dict) -> dict:
    """An update keeps just the fields it changes, so accepting it later cannot
    put back an old value of anything else."""
    data = {k: v for k, v in (change.get("data") or {}).items() if k not in COMPUTED and k not in ("id", "_id")}
    if change["action"] != "update":
        return data
    before = change.get("before") or {}
    return {k: v for k, v in data.items() if not editor._is_empty(v) and v != before.get(k)}


def _exists(user_id: int, pool: str) -> bool:
    with db() as conn:
        if is_new(pool):
            sql = "SELECT 1 FROM change_items WHERE user_id=? AND pool=? AND status='pending'"
        else:
            sql = "SELECT 1 FROM travels WHERE user_id=? AND id=?"
        return conn.execute(sql, (user_id, pool)).fetchone() is not None


def _proposal(change: dict, pool: str, joins: bool) -> Optional[dict]:
    """The stored form of one change of a draft, or None when it makes no sense."""
    section = str(change.get("section") or "")
    action = str(change.get("action") or "create").lower()
    if section == "summary":
        action = "create" if is_new(pool) else "update"
    # Only the trip's records wait in the pool; the rest of the app is changed directly.
    if section not in editor.RECORD_SECTIONS or action not in editor.AI_ACTIONS:
        return None
    if section == "travel" and (action == "delete" or (action == "create") == joins):
        return None
    change = {**change, "action": action}
    data, target = _changed_only(change), None
    if action != "create" and section not in SINGLE:
        target = editor._target_id(change, change.get("data") or {})
        if not target:
            return None
    if action == "update" and not data and not change.get("attachmentIds"):
        return None
    before = change.get("before") or {}
    return {
        "section": section, "action": action, "targetId": target,
        "title": str(change.get("title") or ""), "reason": str(change.get("reason") or ""),
        "data": data, "base": {k: before.get(k) for k in data} if action == "update" else {},
        "attachmentIds": [str(a) for a in change.get("attachmentIds") or []],
        "conflictsWith": [str(c) for c in change.get("conflictsWith") or []],
        "conflictNote": str(change.get("conflictNote") or ""),
    }


def store(user_id: int, draft: dict, *, kind: str, title: str, sender: str = "", received_at: str = "") -> dict:
    """Put a draft into the pool of the trip it names, or into a new one."""
    pool = str(draft.get("travelId") or "")
    joins = bool(pool) and _exists(user_id, pool)
    if not joins:
        pool = NEW_PREFIX + uuid.uuid4().hex[:12]
    source_id = uuid.uuid4().hex[:16]
    ids: list[str] = []
    with db() as conn:
        conn.execute(
            "INSERT INTO change_sources (id, user_id, pool, kind, title, sender, received_at, data) VALUES (?,?,?,?,?,?,?,?)",
            (source_id, user_id, pool, kind, title[:300], sender[:200], received_at or _now_iso(), json.dumps({
                "summary": draft.get("summary") or "", "warnings": draft.get("warnings") or [],
                "sessionId": draft.get("sessionId"), "attachments": draft.get("attachments") or [],
            }, ensure_ascii=False)),
        )
        for change in draft.get("changes") or []:
            item = _proposal(change, pool, joins)
            if not item:
                continue
            for old_id in change.get("replaces") or []:
                _take_over(conn, user_id, pool, str(old_id), item)
            item_id = uuid.uuid4().hex[:16]
            conn.execute("INSERT INTO change_items (id, user_id, pool, source_id, data) VALUES (?,?,?,?,?)",
                         (item_id, user_id, pool, source_id, json.dumps(item, ensure_ascii=False)))
            ids.append(item_id)
    return {"sourceId": source_id, "pool": pool, "items": len(ids), "itemIds": ids}


def _take_over(conn, user_id: int, pool: str, old_id: str, item: dict) -> None:
    """``item`` replaces an older proposal and inherits its files and fields."""
    row = conn.execute("SELECT data FROM change_items WHERE id=? AND user_id=? AND pool=? AND status='pending'", (old_id, user_id, pool)).fetchone()
    if not row:
        return
    old = json.loads(row["data"])
    item["attachmentIds"] = list(dict.fromkeys([*old["attachmentIds"], *item["attachmentIds"]]))
    if (old["section"], old["action"], old["targetId"]) == (item["section"], item["action"], item["targetId"]):
        item["data"] = {**old["data"], **item["data"]}
        item["base"] = {**item["base"], **old["base"]}
    conn.execute("UPDATE change_items SET status='replaced' WHERE id=?", (old_id,))


# ── reading ───────────────────────────────────────────────────────────────────

def _pending(user_id: int, pool: Optional[str] = None) -> list[dict]:
    with db() as conn:
        rows = conn.execute(
            "SELECT id, pool, source_id, data FROM change_items WHERE user_id=? AND status='pending' AND (? IS NULL OR pool=?) ORDER BY rowid",
            (user_id, pool, pool)).fetchall()
    return [{"id": r["id"], "pool": r["pool"], "sourceId": r["source_id"], **json.loads(r["data"])} for r in rows]


def _current(user_id: int, item: dict) -> Optional[dict]:
    """The record as it is now; None for a new one or one that is gone."""
    if item["action"] == "create":
        return None
    section = item["section"]
    if section in TABLE_OF:
        return editor._get_table_record_raw(user_id, TABLE_OF[section], item["targetId"])
    travel = editor._get_travel_raw(user_id, item["pool"])
    if section == "travel" or travel is None:
        return travel
    if section == "summary":
        return travel.get("summary") or {}
    return editor._get_embedded_record(travel, "accommodation", item["targetId"])


def _revision(item: dict, current: Optional[dict]) -> str:
    """Changes whenever the proposal, or a field it would overwrite, changes."""
    now = current is not None if item["action"] != "update" else {k: (current or {}).get(k) for k in item["data"]}
    seen = json.dumps([item["data"], now], sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(seen.encode()).hexdigest()[:16]


def _contradict(a: dict, b: dict) -> bool:
    if b["id"] in a["conflictsWith"] or a["id"] in b["conflictsWith"]:
        return True
    if "create" in (a["action"], b["action"]) or (a["section"], a["targetId"]) != (b["section"], b["targetId"]):
        return False
    if a["action"] != b["action"]:
        return True
    return a["action"] == "update" and any(a["data"][k] != b["data"][k] for k in a["data"].keys() & b["data"].keys())


def _describe(user_id: int, items: list[dict]) -> list[dict]:
    """Proposals of one pool with the current state of what they change."""
    out = []
    for item in items:
        current = _current(user_id, item)
        out.append({
            **{k: item[k] for k in ("id", "sourceId", "section", "action", "targetId", "title", "reason", "data", "attachmentIds", "conflictNote")},
            "before": current and {k: v for k, v in current.items() if k not in COMPUTED},
            "missing": item["action"] != "create" and current is None,
            # Fields somebody edited since the proposal was made.
            "stale": [k for k in item["base"] if current is not None
                      and current.get(k) not in (item["base"][k], item["data"].get(k))],
            "conflictsWith": [o["id"] for o in items if o is not item and _contradict(item, o)],
            "revision": _revision(item, current),
        })
    return out


def _source_view(row) -> dict:
    body = json.loads(row["data"])
    return {
        "id": row["id"], "kind": row["kind"], "title": row["title"], "sender": row["sender"], "receivedAt": row["received_at"],
        "summary": body["summary"], "warnings": body["warnings"],
        "attachments": [{k: a.get(k) for k in ("id", "filename", "mimeType", "size")} for a in body["attachments"]],
    }


def overview(user_id: int) -> dict:
    by_pool: dict[str, list[dict]] = {}
    for item in _pending(user_id):
        by_pool.setdefault(item["pool"], []).append(item)
    with db() as conn:
        sources = {r["id"]: r for r in conn.execute("SELECT * FROM change_sources WHERE user_id=?", (user_id,))}
        batches = conn.execute(
            "SELECT * FROM change_batches WHERE user_id=? AND created_at > ? ORDER BY created_at DESC, rowid DESC LIMIT 20",
            (user_id, _days_ago(KEEP_DAYS))).fetchall()
    pools = []
    for pool, items in by_pool.items():
        travel = None if is_new(pool) else editor._get_travel_raw(user_id, pool)
        if travel is None and not is_new(pool):
            continue  # the trip was deleted, so there is nothing left to change
        pools.append({
            "id": pool,
            "travel": travel and {k: travel.get(k) for k in ("id", "name", "startDate", "endDate")},
            "sources": [_source_view(sources[s]) for s in dict.fromkeys(i["sourceId"] for i in items) if s in sources],
            "items": _describe(user_id, items),
        })
    pools.sort(key=lambda p: (p["travel"] is None, (p["travel"] or {}).get("startDate") or ""))
    return {"pools": pools, "recordings": _recordings(user_id), "history": [{
        "id": b["id"], "travelId": b["travel_id"], "title": b["title"], "createdAt": b["created_at"],
        "count": len(json.loads(b["items"])), "undoneAt": b["undone_at"], "canUndo": b["undo"] is not None,
    } for b in batches]}


def counts(user_id: int) -> dict:
    with db() as conn:
        rows = conn.execute(
            "SELECT pool, COUNT(*) n FROM change_items i WHERE user_id=? AND status='pending' AND "
            "(pool LIKE 'new-%' OR EXISTS (SELECT 1 FROM travels t WHERE t.id=i.pool AND t.user_id=i.user_id)) GROUP BY pool",
            (user_id,)).fetchall()
    by_pool = {r["pool"]: r["n"] for r in rows}
    # A GPS recording waiting for review is part of the same inbox: its proposals count
    # towards its trip, one that is not analysed yet counts as one thing to do.
    for rec in _recordings(user_id):
        key = rec["travelId"] or RECORDINGS_POOL
        by_pool[key] = by_pool.get(key, 0) + max(1, rec["waiting"])
    return {"total": sum(by_pool.values()), "pools": by_pool}


RECORDINGS_POOL = "new-recordings"


def _recordings(user_id: int) -> list[dict]:
    from . import recorder_service  # the recorder imports the editor too; keep the import lazy
    from .. import modules
    if not modules.is_active("recorder"):
        return []
    try:
        return recorder_service.review_queue(user_id)
    except Exception:  # the inbox must open even when one recording is unreadable
        log.exception("recorder review queue failed")
        return []


def context_for_ai(user_id: int) -> dict:
    """Trips a message may concern, with their bookings, and everything that waits."""
    ds = get_data_service(user_id)
    today = date.today()
    hidden = COMPUTED | {"summary", "plan", "planView", "planViewPrevious", "timeline", "coverImage", "coverThumbnail", "photos"}

    def slim(records: list[dict]) -> list[dict]:
        return [{k: v for k, v in r.items() if k not in hidden and not editor._is_empty(v)} for r in records]

    near = [t for t in ds.travels if (t.get("endDate") or "") >= (today - timedelta(days=14)).isoformat()]
    near.sort(key=lambda t: t.get("startDate") or "")
    waiting: dict[str, list[dict]] = {}
    for item in _pending(user_id):
        waiting.setdefault(item["pool"], []).append({k: item[k] for k in ("id", "section", "action", "targetId", "title", "data")})
    return {
        "today": today.isoformat(),
        "currentTravels": [{
            **slim([t])[0], "accommodation": slim(t.get("accommodation") or []),
            "flights": slim(ds.get_flights_by_travel_id(t["id"])),
            "carTrips": slim(ds.get_car_trips_by_travel_id(t["id"])),
            "otherTransports": slim(ds.get_other_transports_by_travel_id(t["id"])),
            "activities": slim([e for e in ds.get_expense_items_by_travel_id(t["id"]) if e.get("kind") == "activity"]),
        } for t in near[:6]],
        "pendingChanges": waiting,
    }


# ── deciding ──────────────────────────────────────────────────────────────────

def edit_item(user_id: int, item_id: str, data: dict) -> dict:
    items = _pending(user_id)
    item = next((i for i in items if i["id"] == item_id), None)
    if not item or item["action"] == "delete":
        raise PoolError("Tej propozycji nie można już edytować")
    current = _current(user_id, item) or {}
    item["data"], _ = app_schema.normalize_record(item["section"], data)
    item["data"] = _changed_only({"action": item["action"], "data": item["data"], "before": current})
    if item["action"] == "update":
        # The person has just seen the current values, so they are the new base.
        item["base"] = {k: current.get(k) for k in item["data"]}
    with db() as conn:
        conn.execute("UPDATE change_items SET data=? WHERE id=?", (json.dumps(
            {k: v for k, v in item.items() if k not in ("id", "pool", "sourceId")}, ensure_ascii=False), item_id))
    return next(i for i in _describe(user_id, [i for i in items if i["pool"] == item["pool"]]) if i["id"] == item_id)


def reject(user_id: int, item_ids: list[str]) -> int:
    with db() as conn:
        return sum(conn.execute("UPDATE change_items SET status='rejected' WHERE id=? AND user_id=? AND status='pending'",
                                (i, user_id)).rowcount for i in item_ids)


def _rename(conn, user_id: int, old: str, new: str) -> None:
    for table in ("change_items", "change_sources"):
        conn.execute(f"UPDATE {table} SET pool=? WHERE user_id=? AND pool=?", (new, user_id, old))


def assign(user_id: int, pool: str, travel_id: str) -> None:
    """Point the proposals of an unrecognised trip at an existing one."""
    if not is_new(pool) or is_new(travel_id) or not _exists(user_id, travel_id):
        raise PoolError("Nie ma takiej podróży")
    with db() as conn:
        for item in _pending(user_id, pool):
            if item["section"] == "travel":
                conn.execute("UPDATE change_items SET status='replaced' WHERE id=?", (item["id"],))
        _rename(conn, user_id, pool, travel_id)


def apply(user_id: int, pool: str, chosen: dict[str, str]) -> dict:
    """``chosen``: proposal id → the revision the person was looking at."""
    items = _pending(user_id, pool)
    views = {v["id"]: v for v in _describe(user_id, items)}
    if not chosen:
        raise PoolError("Nie wybrano żadnej zmiany")
    for item_id, revision in chosen.items():
        view = views.get(item_id)
        if not view or view["revision"] != revision:
            raise PoolConflict("Podróż lub propozycja zmieniła się w międzyczasie. Sprawdź zmiany jeszcze raz.")
        if view["missing"]:
            raise PoolConflict(f"Nie ma już wpisu, którego dotyczy „{view['title']}”.")
        if set(view["conflictsWith"]) & chosen.keys():
            raise PoolConflict(f"„{view['title']}” wyklucza się z inną wybraną zmianą. Zostaw jedną z nich.")
    changes = [i for i in items if i["id"] in chosen]
    if is_new(pool) and not any(c["section"] == "travel" for c in changes):
        raise PoolError("Wybierz też utworzenie podróży albo przypisz zmiany do istniejącej.")

    with db() as conn:
        sources = [json.loads(r["data"]) for r in conn.execute(
            "SELECT data FROM change_sources WHERE user_id=? AND pool=?", (user_id, pool))]
    wanted = {a for c in changes for a in c["attachmentIds"]}
    files = {a["id"]: a for s in sources for a in s["attachments"] if a["id"] in wanted}
    draft = {
        "travelId": None if is_new(pool) else pool,
        "changes": [{**c, "attachmentIds": [a for a in c["attachmentIds"] if a in files]} for c in changes],
        "attachments": list(files.values()),
        "sessionIds": [s["sessionId"] for s in sources if s.get("sessionId")],
    }
    before = _snapshot(user_id, pool)
    known = _travel_ids(user_id)
    try:
        travel_id = editor.apply_ai_draft(user_id, draft, list(chosen), "replace")["travelId"]
    except Exception:
        # All or nothing: take back what was written before the failure.
        for written in (_travel_ids(user_id) - known) if is_new(pool) else [pool]:
            _restore(user_id, written, _difference(before, _snapshot(user_id, written)))
        raise
    batch_id = uuid.uuid4().hex[:16]
    with db() as conn:
        conn.execute(
            "INSERT INTO change_batches (id, user_id, travel_id, pool, title, items, undo) VALUES (?,?,?,?,?,?,?)",
            (batch_id, user_id, travel_id, pool, changes[0]["title"], json.dumps(list(chosen)),
             json.dumps(_difference(before, _snapshot(user_id, travel_id)), ensure_ascii=False)))
        for item_id in chosen:
            conn.execute("UPDATE change_items SET status='applied' WHERE id=?", (item_id,))
            # The other side of a contradiction is decided against by this
            # operation; its id as the status lets an undo bring it back.
            for other in views[item_id]["conflictsWith"]:
                conn.execute("UPDATE change_items SET status=? WHERE id=? AND status='pending'", (batch_id, other))
        _rename(conn, user_id, pool, travel_id)
    return {"batchId": batch_id, "travelId": travel_id, "applied": len(chosen)}


def undo(user_id: int, batch_id: str) -> dict:
    """Put the trip back and return the proposals to the pool."""
    with db() as conn:
        batch = conn.execute("SELECT * FROM change_batches WHERE id=? AND user_id=?", (batch_id, user_id)).fetchone()
    if not batch or batch["undo"] is None:
        raise PoolError("Tej operacji nie można już cofnąć")
    travel_id, changes = batch["travel_id"], json.loads(batch["undo"])
    now = _snapshot(user_id, travel_id)
    if any(_edited(now.get(key), change) for key, change in changes.items()):
        raise PoolConflict("Te same dane zostały później zmienione, więc nie można ich bezpiecznie cofnąć.")
    created = is_new(batch["pool"])
    if created and now.keys() - changes.keys():
        raise PoolConflict("Do tej podróży dodano już inne wpisy, więc nie można jej cofnąć.")
    _restore(user_id, travel_id, changes)
    with db() as conn:
        conn.execute("UPDATE change_batches SET undone_at=?, undo=NULL WHERE id=?", (_now_iso(), batch_id))
        for item_id in json.loads(batch["items"]):
            conn.execute("UPDATE change_items SET status='pending' WHERE id=? AND user_id=?", (item_id, user_id))
        conn.execute("UPDATE change_items SET status='pending' WHERE status=? AND user_id=?", (batch_id, user_id))
        _rename(conn, user_id, travel_id, batch["pool"])
    return {"travelId": None if created else travel_id}


# ── snapshots ─────────────────────────────────────────────────────────────────
# A trip is flattened to records, every stay on its own, and compared field by
# field: undoing touches only the fields the operation changed.

def _travel_ids(user_id: int) -> set[str]:
    with db() as conn:
        return {r["id"] for r in conn.execute("SELECT id FROM travels WHERE user_id=?", (user_id,))}


def _snapshot(user_id: int, travel_id: str) -> dict[str, dict]:
    travel = editor._get_travel_raw(user_id, travel_id)
    if travel is None:
        return {}
    records = {"travel:" + travel_id: {k: v for k, v in travel.items() if k != "accommodation"}}
    for stay in travel.get("accommodation") or []:
        records[f"accommodation:{stay.get('id')}"] = stay
    with db() as conn:
        for table in ROW_TABLES:
            for row in conn.execute(f"SELECT id, data FROM {table} WHERE user_id=? AND travel_id=?", (user_id, travel_id)):
                records[f"{table}:{row['id']}"] = json.loads(row["data"])
    return records


def _difference(before: dict, after: dict) -> dict[str, dict]:
    """Per record either ``fields`` (name → was, is) or the whole ``before``/``after``."""
    changed = {}
    for key in before.keys() | after.keys():
        was, now = before.get(key), after.get(key)
        if was is None or now is None:
            changed[key] = {"before": was, "after": now}
        elif was != now:
            changed[key] = {"fields": {f: [was.get(f), now.get(f)] for f in was.keys() | now.keys() if was.get(f) != now.get(f)}}
    return changed


def _edited(current: Optional[dict], change: dict) -> bool:
    """Whether the record differs from what the operation left behind."""
    if "fields" in change:
        return current is None or any(current.get(f) != now for f, (_, now) in change["fields"].items() if f not in COMPUTED)
    left = change["after"]
    if current is None or left is None:
        return current is not left
    return any(current.get(k) != left.get(k) for k in (current.keys() | left.keys()) - COMPUTED)


def _restore(user_id: int, travel_id: str, changes: dict[str, dict]) -> None:
    records = _snapshot(user_id, travel_id)
    for key, change in changes.items():
        if "fields" in change:
            record = dict(records.get(key) or {})
            for name, (was, _) in change["fields"].items():
                if was is None:
                    record.pop(name, None)
                else:
                    record[name] = was
            records[key] = record
        elif change["before"] is None:
            records.pop(key, None)
        else:
            records[key] = change["before"]
    travel = records.get("travel:" + travel_id)
    with db() as conn:
        if travel is None:
            conn.execute("DELETE FROM travels WHERE id=? AND user_id=?", (travel_id, user_id))
        else:
            travel = {**travel, "accommodation": [r for k, r in records.items() if k.startswith("accommodation:")]}
            conn.execute("UPDATE travels SET data=? WHERE id=? AND user_id=?", (json.dumps(travel), travel_id, user_id))
        for key in changes:
            table, row_id = key.split(":", 1)
            if table not in ROW_TABLES:
                continue
            if key in records:
                conn.execute(f"INSERT OR REPLACE INTO {table} (id, user_id, travel_id, data) VALUES (?,?,?,?)",
                             (row_id, user_id, travel_id, json.dumps(records[key])))
            else:
                conn.execute(f"DELETE FROM {table} WHERE id=? AND user_id=?", (row_id, user_id))


# ── files ─────────────────────────────────────────────────────────────────────

def _days_ago(days: int) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ")


def attachment(user_id: int, source_id: str, attachment_id: str) -> Optional[dict]:
    """An uploaded file with its ``bytes``, to look at before accepting anything."""
    with db() as conn:
        row = conn.execute("SELECT data FROM change_sources WHERE id=? AND user_id=?", (source_id, user_id)).fetchone()
    if not row:
        return None
    body = json.loads(row["data"])
    return editor._load_temp_attachment(user_id, {"sessionId": body.get("sessionId")}, attachment_id)


def purge() -> int:
    """Forget undo data and uploaded files nobody can use any more. Returns how
    many uploads were removed."""
    limit = _days_ago(KEEP_DAYS)
    with db() as conn:
        conn.execute("UPDATE change_batches SET undo=NULL WHERE created_at < ?", (limit,))
        used = {json.loads(r["data"]).get("sessionId") for r in conn.execute(
            "SELECT data FROM change_sources s WHERE created_at >= ? OR EXISTS "
            "(SELECT 1 FROM change_items i WHERE i.source_id=s.id AND i.status='pending')", (limit,))}
    removed = 0
    # A draft still open in the AI editor is not in the database, hence the two days.
    fresh = datetime.now().timestamp() - 2 * 86400
    for session in (settings.data_path / "assets" / "ai_uploads" / "tmp").glob("*/*"):
        if session.is_dir() and session.name not in used and session.stat().st_mtime < fresh:
            shutil.rmtree(session, ignore_errors=True)
            removed += 1
    return removed
