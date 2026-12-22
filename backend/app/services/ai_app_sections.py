"""Everything outside the travel records that a person can change by hand, for the AI editor.

``ai_editor_service`` has always handled the trip's records (travel, stays,
transports, activities, purchases, photos, summary). This module adds the rest of
the application: the plan scratchpad, the plan view (days, items, bookings with
their purchase deadlines, tips), documents, reminders and their settings, pending
changes, NAS/Immich library frames, GPS recordings, generated trip plans and the
installation's settings.

Every section here has the same four parts:

* ``before``  the stored value the change starts from (shown in the review),
* ``check``   a dry run of the same validator the save uses (a preflight error, not
              a half-applied draft),
* ``apply``   the save, always through the service that owns the data (its
              cleaner strips media signatures and validates, exactly like the
              screen the person would use),
* ``state``   (in :func:`app_state`) the current data the model sees, read fresh
              for every draft and cut to a size budget.

What the fields are called and which values they take is not written here: it
comes from ``frontend/src/config/entityFields.ts`` through ``entity_schema.json``
(see ``app_schema``). ``tests/test_ai_app_knowledge.py`` fails when a write
endpoint, a table, a validator key or an option list is not covered.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Any, Callable, Dict, List, Optional, Tuple

# The trip's own records; their handling lives in ai_editor_service.
RECORD_SECTIONS = frozenset({"travel", "accommodation", "flight", "carTrip", "otherTransport", "timeline", "souvenir", "photo", "summary"})

# Budget of the "current state" block of the prompt, in characters of JSON.
STATE_BUDGET = 150_000
_MASK = "•••"


@dataclass(frozen=True)
class Ctx:
    user_id: int
    travel_id: Optional[str]
    is_admin: bool = False


@dataclass(frozen=True)
class Section:
    name: str
    actions: Tuple[str, ...]
    # "travel" sections need the draft's travel; "global" ones belong to the account.
    scope: str
    target: str
    before: Callable[[Ctx, Optional[str], dict], Optional[dict]]
    apply: Callable[[Ctx, str, Optional[str], dict], None]
    check: Optional[Callable[[Ctx, str, Optional[str], dict], None]] = None
    required: Tuple[str, ...] = ()
    admin_only: bool = False
    # Actions that need no targetId (sections there is only one of).
    single: bool = False
    rules: str = ""
    extra: Dict[str, Any] = field(default_factory=dict)


class SectionError(ValueError):
    """The message is for the user."""


# ── small helpers ─────────────────────────────────────────────────────────────

def merge(current: Any, patch: Any) -> Any:
    """Deep merge for nested dicts; ``None`` in the patch removes the key; lists are replaced."""
    if not isinstance(current, dict) or not isinstance(patch, dict):
        return patch
    out = dict(current)
    for key, value in patch.items():
        if value is None:
            out.pop(key, None)
        elif isinstance(value, dict) and isinstance(out.get(key), dict):
            out[key] = merge(out[key], value)
        else:
            out[key] = value
    return out


def _cut(value: Any, limit: int) -> Any:
    if isinstance(value, str) and len(value) > limit:
        return value[:limit] + "…"
    return value


def _size(value: Any) -> int:
    return len(json.dumps(value, ensure_ascii=False, default=str))


def _need_travel(ctx: Ctx) -> str:
    if not ctx.travel_id:
        raise SectionError("Ta zmiana wymaga wybranej podróży.")
    return ctx.travel_id


# ── plan scratchpad (travels.data.plan) ───────────────────────────────────────

def _travel_blob(ctx: Ctx) -> dict:
    from .ai_editor_service import _get_travel_raw

    travel = _get_travel_raw(ctx.user_id, _need_travel(ctx))
    if travel is None:
        raise SectionError("Wybrana podróż nie istnieje.")
    return travel


def _plan_blocks(ctx: Ctx) -> List[dict]:
    plan = _travel_blob(ctx).get("plan")
    return list(plan.get("blocks") or []) if isinstance(plan, dict) else []


def _plan_doc(ctx: Ctx, data: dict) -> dict:
    from ..api.editor import _PLAN_MAX_BYTES, _clean_plan_sheet
    from . import travel_plan_service as plan_svc

    blocks = data.get("blocks")
    if not isinstance(blocks, list):
        raise SectionError("Plan: podaj pełną listę bloków (blocks).")
    known = {b.get("id"): b for b in _plan_blocks(ctx) if isinstance(b, dict)}
    # A block sent with its id keeps every key it does not repeat (tables, images, long text).
    merged = [merge(known[b["id"]], b) if isinstance(b, dict) and b.get("id") in known else b for b in blocks]
    try:
        cleaned = plan_svc.clean_blocks(merged, _clean_plan_sheet)
    except ValueError as exc:
        raise SectionError(f"Plan: niepoprawny blok ({exc}).")
    doc = {"version": 2, "blocks": cleaned, **plan_svc.legacy_fields(cleaned)}
    if len(json.dumps(doc)) > _PLAN_MAX_BYTES:
        raise SectionError("Plan jest za duży.")
    return doc


def _plan_before(ctx: Ctx, target: Optional[str], data: dict) -> Optional[dict]:
    return {"blocks": _plan_blocks(ctx)}


def _plan_check(ctx: Ctx, action: str, target: Optional[str], data: dict) -> None:
    _plan_doc(ctx, data)


def _plan_apply(ctx: Ctx, action: str, target: Optional[str], data: dict) -> None:
    from . import editor_service

    if not editor_service.save_travel_plan(ctx.user_id, _need_travel(ctx), _plan_doc(ctx, data)):
        raise SectionError("Nie znaleziono podróży.")


# ── plan view (travels.data.planView) ─────────────────────────────────────────

def _view(ctx: Ctx) -> dict:
    from . import plan_view_service as pv

    try:
        view = pv.get_view(ctx.user_id, _need_travel(ctx))
    except LookupError:
        raise SectionError("Nie znaleziono podróży.")
    view = json.loads(json.dumps(view)) if view else {"version": 1, "party": [], "modules": {}}
    view.setdefault("modules", {})
    return view


def _days(view: dict) -> List[dict]:
    return view["modules"].setdefault("days", [])


def _day_key(target: Optional[str]) -> str:
    return str(target or "").removeprefix("day-")


def _find_item(view: dict, item_id: Optional[str]) -> Tuple[Optional[dict], Optional[dict]]:
    for day in view["modules"].get("days") or []:
        for item in day.get("items") or []:
            if item.get("id") == item_id:
                return day, item
    return None, None


def _bookings(view: dict) -> List[dict]:
    return view["modules"].setdefault("bookings", {"items": []}).setdefault("items", [])


def _view_edit(ctx: Ctx, section: str, action: str, target: Optional[str], data: dict) -> dict:
    """The whole plan view after one change; raises SectionError when it makes no sense."""
    from . import plan_view_service as pv

    view = _view(ctx)
    data = dict(data)
    if section == "planView":
        if "party" in data:
            view["party"] = data["party"] or []
        if isinstance(data.get("overview"), dict):
            view["modules"]["overview"] = merge(view["modules"].get("overview") or {}, data["overview"])
        if "tips" in data:
            view["modules"]["tips"] = {"items": data["tips"] or []}
    elif section == "planDay":
        when = _day_key(target) or str(data.get("date") or "")
        days = _days(view)
        day = next((d for d in days if d.get("date") == when), None)
        if action == "delete":
            if not day:
                raise SectionError(f"Plan nie ma dnia {when}.")
            days.remove(day)
        else:
            fields = {k: v for k, v in data.items() if k not in ("id", "date", "items")}
            if day:
                day.update(merge(day, fields))
            else:
                days.append({"date": when, "items": [], **fields})
    elif section == "planItem":
        day, item = _find_item(view, target)
        move_to = str(data.pop("date", "") or "")
        if action == "create":
            if not move_to:
                raise SectionError("Nowy punkt planu potrzebuje daty dnia (date).")
            item = {k: v for k, v in data.items() if k != "id"}
        elif not item:
            raise SectionError("Plan nie ma takiego punktu.")
        if action == "delete":
            day["items"].remove(item)
        else:
            if action == "update":
                day["items"].remove(item)
                item = merge(item, data)
            when = move_to or (day or {}).get("date")
            days = _days(view)
            dest = next((d for d in days if d.get("date") == when), None)
            if dest is None:
                dest = {"date": when, "items": []}
                days.append(dest)
            dest.setdefault("items", []).append(item)
            dest["items"].sort(key=lambda i: str(i.get("time") or "99:99"))
    elif section == "planBooking":
        items = _bookings(view)
        found = next((b for b in items if b.get("id") == target), None)
        if action == "create":
            items.append({k: v for k, v in data.items() if k not in ("id", "opens")})
        elif not found:
            raise SectionError("Plan nie ma takiej rezerwacji.")
        elif action == "delete":
            items.remove(found)
        else:
            if any(k in data for k in ("forDate", "buyDaysBefore")) and "due" not in data:
                # The deadline follows the visit day; an old fixed date must not survive the change.
                data["due"] = None
            items[items.index(found)] = merge(found, {k: v for k, v in data.items() if k not in ("id", "opens")})
    try:
        return pv.clean_view(view)
    except ValueError as exc:
        raise SectionError(f"Plan: niepoprawne dane ({exc}).")


def _view_before(section: str) -> Callable[[Ctx, Optional[str], dict], Optional[dict]]:
    def before(ctx: Ctx, target: Optional[str], data: dict) -> Optional[dict]:
        view = _view(ctx)
        mods = view["modules"]
        if section == "planView":
            return {"party": view.get("party") or [], "overview": mods.get("overview") or {}, "tips": (mods.get("tips") or {}).get("items") or []}
        if section == "planDay":
            when = _day_key(target) or str(data.get("date") or "")
            day = next((d for d in mods.get("days") or [] if d.get("date") == when), None)
            return day and {**{k: v for k, v in day.items() if k != "items"}, "itemCount": len(day.get("items") or [])}
        if section == "planItem":
            day, item = _find_item(view, target)
            return item and {**item, "date": day.get("date")}
        if section == "planBooking":
            return next((b for b in (mods.get("bookings") or {}).get("items") or [] if b.get("id") == target), None)
        return None
    return before


def _view_check(section: str):
    def check(ctx: Ctx, action: str, target: Optional[str], data: dict) -> None:
        _view_edit(ctx, section, action, target, data)
    return check


def _view_apply(section: str):
    def apply(ctx: Ctx, action: str, target: Optional[str], data: dict) -> None:
        from . import plan_view_service as pv

        pv.save_view(ctx.user_id, _need_travel(ctx), _view_edit(ctx, section, action, target, data), keep_previous=True)
    return apply


# ── documents ─────────────────────────────────────────────────────────────────

def _masked(number: str) -> str:
    number = str(number or "")
    return f"{_MASK}{number[-3:]}" if len(number) > 3 else (_MASK if number else "")


def _doc_public(doc: dict) -> dict:
    return {**{k: v for k, v in doc.items() if k not in ("files", "unreadable", "mine", "owner")},
            "number": _masked(doc.get("number")), "fileCount": len(doc.get("files") or [])}


def _doc_body(ctx: Ctx, action: str, target: Optional[str], data: dict) -> dict:
    from . import document_service as ds

    current: dict = {}
    if action != "create":
        try:
            current = ds._own(ctx.user_id, str(target))
        except LookupError:
            raise SectionError("Nie ma takiego dokumentu.")
    body = {**{k: v for k, v in current.items() if k not in ("id", "files")}, **data}
    if not data.get("number") or str(data.get("number")).startswith(_MASK):
        body["number"] = current.get("number", "")  # the model sees only the last digits
    return body


def _doc_before(ctx: Ctx, target: Optional[str], data: dict) -> Optional[dict]:
    from . import document_service as ds

    try:
        return _doc_public(ds._own(ctx.user_id, str(target)))
    except LookupError:
        return None


def _doc_check(ctx: Ctx, action: str, target: Optional[str], data: dict) -> None:
    from . import document_service as ds

    if action != "delete":
        try:
            ds._clean(_doc_body(ctx, action, target, data))
        except ds.DocumentError as exc:
            raise SectionError(f"Dokument: {exc}.")


def _doc_apply(ctx: Ctx, action: str, target: Optional[str], data: dict) -> None:
    from . import document_service as ds

    if action == "delete":
        ds.remove(ctx.user_id, str(target))
    else:
        ds.save(ctx.user_id, _doc_body(ctx, action, target, data), None if action == "create" else str(target))


# ── reminders ─────────────────────────────────────────────────────────────────

def _reminder_before(ctx: Ctx, target: Optional[str], data: dict) -> Optional[dict]:
    from . import reminder_service as rs

    item = next((i for i in rs.view(ctx.user_id)["items"] if i["id"] == target), None)
    return item and {"status": item["status"], "until": item["snoozedUntil"], "title": item["title"], "text": item["text"], "at": item["at"]}


def _reminder_check(ctx: Ctx, action: str, target: Optional[str], data: dict) -> None:
    from . import reminder_service as rs

    if data.get("status") not in rs.STATUSES:
        raise SectionError(f"Przypomnienie: stan musi być jednym z {', '.join(rs.STATUSES)}.")
    if data["status"] == "snoozed" and not data.get("until"):
        raise SectionError("Przypomnienie: odłożenie wymaga godziny (until).")


def _reminder_apply(ctx: Ctx, action: str, target: Optional[str], data: dict) -> None:
    from . import reminder_service as rs

    try:
        rs.set_state(ctx.user_id, str(target), data["status"], data.get("until"))
    except rs.ReminderError as exc:
        raise SectionError(str(exc))


def _prefs_public(prefs: dict) -> dict:
    return {
        "kinds": prefs["kinds"],
        "checkin": [{"airline": k, "hours": v} for k, v in sorted(prefs["checkin"].items())],
        "quiet": prefs["quiet"], "timezone": prefs["timezone"], "email": prefs["email"], "phone": prefs["phone"],
    }


def _prefs_before(ctx: Ctx, target: Optional[str], data: dict) -> Optional[dict]:
    from . import reminder_service as rs

    return _prefs_public(rs.load_prefs(ctx.user_id))


def _prefs_body(ctx: Ctx, data: dict) -> dict:
    from . import reminder_service as rs

    current = rs.load_prefs(ctx.user_id)
    body = merge(_prefs_public(current), {k: v for k, v in data.items() if k != "push"})
    checkin = {}
    for row in body.get("checkin") or []:
        if isinstance(row, dict) and row.get("airline"):
            checkin[str(row["airline"])] = row.get("hours")
    body["checkin"] = checkin
    # Push addresses carry tokens: an empty token keeps the stored one.
    body["push"] = [{**p, "token": ""} for p in current["push"]]
    return body


def _is_trusted(ctx: Ctx) -> bool:
    from .mailbox_service import is_trusted

    return is_trusted(ctx.is_admin)


def _prefs_check(ctx: Ctx, action: str, target: Optional[str], data: dict) -> None:
    body = _prefs_body(ctx, data)
    for row in body["checkin"].values():
        if not isinstance(row, (int, float)) or not 1 <= row <= 2000:
            raise SectionError("Odprawa otwiera się od 1 do 2000 godzin przed odlotem.")


def _prefs_apply(ctx: Ctx, action: str, target: Optional[str], data: dict) -> None:
    from . import reminder_service as rs

    try:
        rs.save_prefs(ctx.user_id, _prefs_body(ctx, data), _is_trusted(ctx))
    except (rs.ReminderError, ValueError) as exc:
        raise SectionError(str(exc))


# ── pending changes (pool) ────────────────────────────────────────────────────

def _pool_item(ctx: Ctx, target: Optional[str]) -> Optional[dict]:
    from . import pool_service as ps

    return next((i for i in ps._pending(ctx.user_id) if i["id"] == target), None)


def _pool_before(ctx: Ctx, target: Optional[str], data: dict) -> Optional[dict]:
    item = _pool_item(ctx, target)
    return item and {k: item.get(k) for k in ("section", "action", "targetId", "title", "data")}


def _pool_check(ctx: Ctx, action: str, target: Optional[str], data: dict) -> None:
    item = _pool_item(ctx, target)
    if action == "update" and (not item or item["action"] == "delete" or not isinstance(data.get("data"), dict)):
        raise SectionError("Tej propozycji nie można edytować; podaj jej nowe dane jako obiekt (data).")


def _pool_apply(ctx: Ctx, action: str, target: Optional[str], data: dict) -> None:
    from . import pool_service as ps

    if action == "delete":
        ps.reject(ctx.user_id, [str(target)])
    else:
        ps.edit_item(ctx.user_id, str(target), data["data"])


# ── NAS / Immich library frames ───────────────────────────────────────────────

def _lib_before(ctx: Ctx, target: Optional[str], data: dict) -> Optional[dict]:
    from . import library_service as lib

    item = lib.get_item(ctx.user_id, str(target))
    return item and {k: item.get(k) for k in ("filename", "date", "travelId", "favorite", "hidden", "location", "coordinates")}


def _lib_check(ctx: Ctx, action: str, target: Optional[str], data: dict) -> None:
    from ..database import db

    if data.get("travelId"):
        with db() as conn:
            if not conn.execute("SELECT 1 FROM travels WHERE id=? AND user_id=?", (data["travelId"], ctx.user_id)).fetchone():
                raise SectionError("Zdjęcie z biblioteki: nie ma takiej podróży.")


def _lib_apply(ctx: Ctx, action: str, target: Optional[str], data: dict) -> None:
    from . import library_service as lib

    patch = {k: data[k] for k in lib.BULK_FIELDS if k in data}
    try:
        if lib.update_item(ctx.user_id, str(target), patch) is None:
            raise SectionError("Nie ma takiego zdjęcia w bibliotece.")
    except ValueError as exc:
        raise SectionError(str(exc))


# ── GPS recorder ──────────────────────────────────────────────────────────────

def _rec_before(ctx: Ctx, target: Optional[str], data: dict) -> Optional[dict]:
    from . import recorder_service as rec

    found = rec.get_recording(ctx.user_id, str(target))
    return found and {k: found.get(k) for k in (*rec._PATCHABLE, "startedAt")}


def _rec_apply(ctx: Ctx, action: str, target: Optional[str], data: dict) -> None:
    from . import recorder_service as rec

    if action == "delete":
        rec.delete_recording(ctx.user_id, str(target))
    elif rec.update_recording(ctx.user_id, str(target), {k: data[k] for k in rec._PATCHABLE if k in data}) is None:
        raise SectionError("Nie ma takiej rejestracji.")


def _note_find(ctx: Ctx, target: Optional[str], data: dict) -> Tuple[Optional[str], Optional[dict]]:
    from . import recorder_service as rec

    ids = [data["recordingId"]] if data.get("recordingId") else [r["id"] for r in rec.list_recordings(ctx.user_id)]
    for rec_id in ids:
        found = rec.get_recording(ctx.user_id, rec_id) or {}
        note = next((n for n in found.get("notes") or [] if n.get("id") == target), None)
        if note:
            return rec_id, note
    return (data.get("recordingId"), None)


def _note_before(ctx: Ctx, target: Optional[str], data: dict) -> Optional[dict]:
    rec_id, note = _note_find(ctx, target, data)
    return note and {**note, "recordingId": rec_id}


def _note_check(ctx: Ctx, action: str, target: Optional[str], data: dict) -> None:
    from . import recorder_service as rec

    if action == "create" and not rec.get_recording(ctx.user_id, str(data.get("recordingId") or "")):
        raise SectionError("Notatka: podaj istniejącą rejestrację (recordingId).")
    if action != "delete" and not str(data.get("text") or "").strip():
        raise SectionError("Notatka: pusta treść.")


def _note_apply(ctx: Ctx, action: str, target: Optional[str], data: dict) -> None:
    from . import recorder_service as rec

    if action == "create":
        rec.add_note(ctx.user_id, str(data["recordingId"]), data)
        return
    rec_id, note = _note_find(ctx, target, data)
    if not note or not rec.update_note(ctx.user_id, str(rec_id), str(target), None if action == "delete" else str(data.get("text") or note.get("text"))):
        raise SectionError("Nie ma takiej notatki.")


# ── generated trip plans (Generator planów) ───────────────────────────────────

def _trip_plan_before(ctx: Ctx, target: Optional[str], data: dict) -> Optional[dict]:
    from . import trip_planner_service as tp

    plan = tp.get_plan(ctx.user_id, str(target))
    return plan and {k: plan.get(k) for k in ("meta", "itinerary", "convertedTravelId")}


def _trip_plan_apply(ctx: Ctx, action: str, target: Optional[str], data: dict) -> None:
    from . import trip_planner_service as tp

    if action == "delete":
        ok = tp.delete_plan(ctx.user_id, str(target))
    else:
        current = tp.get_plan(ctx.user_id, str(target)) or {}
        patch = {}
        if isinstance(data.get("meta"), dict):
            patch["meta"] = merge(current.get("meta") or {}, data["meta"])
        if isinstance(data.get("itinerary"), list):
            patch["itinerary"] = data["itinerary"]
        ok = tp.update_plan(ctx.user_id, str(target), patch)
    if not ok:
        raise SectionError("Nie ma takiego planu.")


# ── installation settings (admin) ─────────────────────────────────────────────

# AI field → instance key. Address, access and mode change how people reach the
# app or which accounts exist, so they stay in the settings screen.
INSTANCE_KEYS = {"currency": "currency", "timezone": "timezone", "language": "language",
                 "backupDaily": "backup_daily", "backupKeep": "backup_keep", "updateCheck": "update_check"}
INSTANCE_EXCLUDED = {"setup_done", "mode", "access", "base_url"}


def _instance_before(ctx: Ctx, target: Optional[str], data: dict) -> Optional[dict]:
    from .. import instance

    values = instance.load()
    out: Dict[str, Any] = {}
    for public, key in INSTANCE_KEYS.items():
        raw = values[key]
        out[public] = raw == "1" if key in ("backup_daily", "update_check") else int(raw) if key == "backup_keep" else raw
    return out


def _instance_changes(data: dict) -> dict:
    from .. import instance

    changes = {INSTANCE_KEYS[k]: v for k, v in data.items() if k in INSTANCE_KEYS}
    for key, value in changes.items():
        try:
            instance._clean(key, value)
        except (instance.InstanceError, KeyError, TypeError, ValueError) as exc:
            raise SectionError(f"Ustawienia instancji: {key}: {exc}")
    return changes


def _instance_check(ctx: Ctx, action: str, target: Optional[str], data: dict) -> None:
    _instance_changes(data)


def _instance_apply(ctx: Ctx, action: str, target: Optional[str], data: dict) -> None:
    from .. import instance
    from ..database import db

    changes = _instance_changes(data)
    previous_zone, previous_currency = instance.home_timezone(), instance.main_currency()
    instance.save(changes)
    if instance.home_timezone() != previous_zone:
        with db() as conn:  # same as the settings screen: library times are re-read with the new zone
            conn.execute("UPDATE library_items SET index_rev=0")
    if instance.main_currency() != previous_currency:
        from .currency_backfill import backfill_currency_conversions

        backfill_currency_conversions()


# ── the registry ──────────────────────────────────────────────────────────────

_VIEW_RULES = ("The plan view is saved whole after every change and the previous version is kept for the plan's undo button. "
               "Item and booking ids come from currentPlanView.")

SECTIONS: Dict[str, Section] = {s.name: s for s in (
    Section("plan", ("update",), "travel", "none (one scratchpad per travel)", _plan_before, _plan_apply, _plan_check, single=True,
            rules="data.blocks is the COMPLETE new list of blocks in order (a block left out is deleted). A block sent as {\"id\": …} "
                  "alone stays exactly as stored; send only the keys you change, e.g. {\"id\": \"blk-1\", \"md\": \"…\"}. "
                  "Blocks marked truncated in currentPlan must never get a new md (their text was cut for you). "
                  "New blocks need type; map legs point at place ids of the same block."),
    Section("planView", ("update",), "travel", "none", _view_before("planView"), _view_apply("planView"), _view_check("planView"), single=True,
            rules="party replaces the list; overview merges; tips replaces the list. " + _VIEW_RULES),
    Section("planDay", ("create", "update", "delete"), "travel", "the day's date YYYY-MM-DD", _view_before("planDay"),
            _view_apply("planDay"), _view_check("planDay"), required=("date",),
            rules="A day's items are planItem changes; deleting a day deletes its items. " + _VIEW_RULES),
    Section("planItem", ("create", "update", "delete"), "travel", "the item id", _view_before("planItem"),
            _view_apply("planItem"), _view_check("planItem"), required=("date", "title"),
            rules="date is the plan day the item belongs to (a new date moves it). Nested objects merge; null removes a key. "
                  "Items with status done or a recordRef are already real records: change the record instead. " + _VIEW_RULES),
    Section("planBooking", ("create", "update", "delete"), "travel", "the booking id", _view_before("planBooking"),
            _view_apply("planBooking"), _view_check("planBooking"), required=("title",),
            rules="Purchase deadlines hang on the visit day: give forDate and buyDaysBefore (and opensDaysBefore when sales open "
                  "later) and the server computes due and opens; a ticket reminder ('Do kupienia') is derived from them. Set due "
                  "yourself only when there is no visit day, and only from a stated reason (sales rules, the user's words). "
                  "Changing forDate or buyDaysBefore without due drops the old fixed due. " + _VIEW_RULES),
    Section("document", ("create", "update", "delete"), "global", "the document id", _doc_before, _doc_apply, _doc_check,
            required=("name",),
            rules="The number is shown to you masked (•••123); leave it out unless the user gives a new full number. "
                  "status needed requires due. Files are added on the documents page."),
    Section("reminder", ("update",), "global", "the reminder id from reminders.items", _reminder_before, _reminder_apply,
            _reminder_check,
            rules="Reminders are computed from bookings, plan bookings and documents: to change WHEN or WHAT, change that "
                  "source (a planBooking's forDate/buyDaysBefore, a flight's checkInOpens, a stay's paymentDue, a document's "
                  "expires/due). This section only records the person's decision: status done | dismissed | snoozed (with "
                  "until, local date-time) | open."),
    Section("reminderSettings", ("update",), "global", "none", _prefs_before, _prefs_apply, _prefs_check, single=True,
            rules="kinds.<kind>.lead is hours of notice before the moment; checkin lists airlines whose online check-in opens "
                  "at another time than the default. Push channels are changed only on the settings page."),
    Section("poolItem", ("update", "delete"), "global", "the pending change id from pendingChanges", _pool_before, _pool_apply,
            _pool_check,
            rules="update replaces the proposal's data (same section and fields as that record); delete rejects it. "
                  "Accepting happens on the 'Do zatwierdzenia' page."),
    Section("libraryItem", ("update",), "global", "the frame id (lib:…)", _lib_before, _lib_apply, _lib_check,
            rules="Frames are read-only files on the NAS or in Immich: only travel, favourite, hidden, place name and "
                  "coordinates change. An empty travelId unlinks the frame and lets its date decide again. Coordinates set "
                  "here are kept as manual."),
    Section("recording", ("update", "delete"), "global", "the recording id", _rec_before, _rec_apply,
            rules="Deleting a recording removes its track and draft; records already applied to a travel stay."),
    Section("recordingNote", ("create", "update", "delete"), "global", "the note id", _note_before, _note_apply, _note_check,
            required=("recordingId", "text")),
    Section("tripPlan", ("update", "delete"), "global", "the plan id from tripPlans", _trip_plan_before, _trip_plan_apply,
            rules="A generated trip proposal; converting it into a travel happens on its page."),
    Section("instance", ("update",), "global", "none", _instance_before, _instance_apply, _instance_check, single=True, admin_only=True,
            rules="Installation-wide; only for the administrator. Changing currency recalculates every stored amount."),
)}


# Every write endpoint of the API and who covers it. A section name means the AI
# editor can make the same change; anything else is the reason it cannot.
# tests/test_ai_app_knowledge.py fails for a write endpoint that is not listed.
WRITE_ROUTES: Dict[str, str] = {
    "/api/editor/travels/{travel_id}/plan/ai": "- AI generator of one plan block (returns a draft, saves nothing)",
    "/api/editor/travels/{travel_id}/plan-view/generate": "- AI regeneration of the plan view (run by the Assistant task tripPlan)",
    "/api/editor/travels/{travel_id}/plan-view/undo": "- undo button of the plan view",
    "/api/editor/travels/{travel_id}/plan-view/items/{item_id}/execute": "planItem (status/recordRef) + the record sections",
    "/api/editor/travels/{travel_id}/plan-view/items/{item_id}/status": "planItem",
    "/api/editor/travels/{travel_id}/plan-view": "planView, planDay, planItem, planBooking",
    "/api/editor/travels/{travel_id}/plan": "plan",
    "/api/editor/travels/{travel_id}/summary/generate": "- AI generator of the summary (returns a draft)",
    "/api/editor/travels/{travel_id}/summary": "summary",
    "/api/editor/travels/{travel_id}/accommodations": "accommodation",
    "/api/editor/travels/{travel_id}/flights": "flight",
    "/api/editor/travels/{travel_id}/car-trips": "carTrip",
    "/api/editor/travels/{travel_id}/other-transports": "otherTransport",
    "/api/editor/travels/{travel_id}/expenses": "timeline, souvenir",
    "/api/editor/travels": "travel",
    "/api/editor/flights": "flight",
    "/api/editor/car-trips": "carTrip",
    "/api/editor/other-transports": "otherTransport",
    "/api/editor/expenses/{item_id}/model3d": "- 3D model file upload",
    "/api/editor/expenses": "timeline, souvenir",
    "/api/editor/gpx": "- GPX file upload (attachments of a transport change)",
    "/api/editor/photos/upload": "photo (attachments)",
    "/api/editor/photos": "photo",
    "/api/editor/images": "- file upload/removal (attachments)",
    "/api/editor/documents/upload": "- file upload (attachments)",
    "/api/bulk": "flight, carTrip, otherTransport, timeline, souvenir, photo, accommodation (one change per record)",
    "/api/documents/{document_id}/files": "- document files (uploaded on the documents page)",
    "/api/documents": "document",
    "/api/reminders/items": "reminder",
    "/api/reminders/settings": "reminderSettings",
    "/api/reminders/test": "- sends a test notification",
    "/api/pool/items": "poolItem",
    "/api/pool/reject": "poolItem",
    "/api/pool/history": "- undo of an accepted batch",
    "/api/pool/{pool_id}/apply": "- accepting pending changes (the person's own decision)",
    "/api/pool/{pool_id}/assign": "- assigning a pool to a travel (the person's own decision)",
    "/api/library/items": "libraryItem",
    "/api/library/coordinates": "libraryItem",
    "/api/library/folders": "- library folders (paths on the server)",
    "/api/library/immich": "- Immich connection (address and key)",
    "/api/library/schedule": "- scan schedule",
    "/api/library/scan": "- starting or cancelling a scan",
    "/api/library/match": "- re-matching frames to travels (automatic)",
    "/api/recorder/recordings/{rec_id}/notes": "recordingNote",
    "/api/recorder/recordings/{rec_id}/points": "- GPS fixes uploaded by the phone",
    "/api/recorder/recordings/{rec_id}/import": "- track file import",
    "/api/recorder/recordings/{rec_id}/photos": "- photo upload from the phone",
    "/api/recorder/recordings/{rec_id}/analyze": "- analysis run (run by the Assistant task tripPlan)",
    "/api/recorder/recordings/{rec_id}/apply": "- applying a recorder draft (its own review)",
    "/api/recorder/recordings": "recording",
    "/api/planner/generate": "- AI trip planner (run by the Assistant task tripPlan)",
    "/api/planner/plans/{plan_id}/regenerate": "- AI trip planner (run by the Assistant task tripPlan)",
    "/api/planner/plans/{plan_id}/convert": "- converting a plan into a travel (its own review)",
    "/api/planner/plans": "tripPlan",
    "/api/settings/instance": "instance",
    "/api/settings/modules": "- switching modules on and off (administration)",
    "/api/settings/smtp": "- mail server credentials (secrets)",
    "/api/settings/ai": "- AI provider keys (secrets)",
    "/api/setup": "- first-run wizard",
    "/api/admin": "- administration (accounts, media, backups, updates)",
    "/api/ai/editor": "- this editor",
    "/api/assistant": "- the Assistant's own conversation (this chat)",
    "/api/auth": "- sign-in, passwords and sessions",
    "/api/devices": "- paired devices",
    "/api/mailbox": "- mailbox connection (credentials)",
    "/api/transfer": "- export and import of whole travels",
    "/api/routing": "- route calculation and the GPX the route editor draws (GPX files go through attachments)",
    "/api/photos/location-hints": "- hints for placing a photo (reads only)",
    "/api/photos/by-ids": "- photos a record points at (reads only)",
    "/api/transport/flights/{flight_id}/fr24": "- FlightRadar24 track file of a flight",
    "/api/admin/update": "- application updates",
}

# Every table and where its data reaches the AI editor.
TABLES: Dict[str, str] = {
    "travels": "travel, accommodation, summary, plan, planView/planDay/planItem/planBooking",
    "flights": "flight", "car_trips": "carTrip", "other_transports": "otherTransport", "photos": "photo",
    "souvenirs": "- legacy table, purchases live in expenses", "expenses": "timeline, souvenir",
    "travel_plans": "tripPlan", "documents": "document", "reminder_prefs": "reminderSettings", "reminder_states": "reminder",
    "assistant_threads": "- the Assistant's conversations (the chat itself)", "change_items": "poolItem", "change_sources": "- sources of pending changes (read with poolItem)",
    "change_batches": "- undo history of accepted changes", "library_items": "libraryItem",
    "library_folders": "- library folders (paths on the server)", "library_remotes": "- Immich connections (keys)",
    "library_prefs": "- library scan settings", "recordings": "recording, recordingNote", "recording_points": "- raw GPS fixes",
    "app_settings": "instance (non-secret keys only)", "users": "- accounts", "ai_usage": "- AI cost log",
    "external_cache": "- cache of third-party answers", "invites": "- invitations", "devices": "- paired devices",
    "pairing_codes": "- pairing codes", "mailboxes": "- mailbox credentials", "mail_messages": "- mailbox log",
    "schema_migrations": "- schema version",
}


def get(name: str) -> Optional[Section]:
    return SECTIONS.get(name)


def describe() -> str:
    """The prompt part about these sections: what they are, their targets and their rules."""
    from .app_schema import STORAGE

    lines = ["═══ OTHER DATA YOU CAN CHANGE (beyond the trip's records) ═══",
             "Same change format. Sections marked [account] do not belong to a travel: they need no travelId, and a draft "
             "with only such changes may have travelId null. update merges into the stored value shown in the context; "
             "null removes a key."]
    for s in SECTIONS.values():
        tags = ["account" if s.scope == "global" else "travel", "/".join(s.actions)]
        if s.admin_only:
            tags.append("admin only")
        lines.append(f"- {s.name} [{', '.join(tags)}]: {STORAGE.get(s.name, '')}. targetId: {s.target}.")
        if s.rules:
            lines.append(f"    {s.rules}")
    return "\n".join(lines)


# ── the current state the model sees ──────────────────────────────────────────

def _brief(rec: dict, keys: Tuple[str, ...]) -> dict:
    out = {}
    for key in keys:
        value = rec.get(key)
        if value not in (None, "", [], {}):
            out[key] = _cut(value, 160)
    return out


def _travel_records(ds, travel: dict) -> dict:
    tid = travel["id"]
    expenses = ds.get_expense_items_by_travel_id(tid)
    flights = [{**_brief(f, ("id", "flightNumber", "departureTime", "arrivalTime", "price", "currency", "bookingRef", "checkInOpens")),
                "route": f"{(f.get('from') or {}).get('airport') or ''}-{(f.get('to') or {}).get('airport') or ''}"}
               for f in ds.get_flights_by_travel_id(tid)]
    view = travel.get("planView") if isinstance(travel.get("planView"), dict) else {}
    mods = view.get("modules") or {}
    out = {
        "accommodation": [_brief(a, ("id", "name", "city", "checkIn", "checkOut", "price", "currency", "paymentDue", "freeCancelUntil"))
                          for a in travel.get("accommodation") or []],
        "flights": flights,
        "carTrips": [_brief(c, ("id", "from", "to", "date", "departureTime")) for c in ds.get_car_trips_by_travel_id(tid)],
        "otherTransports": [_brief(o, ("id", "type", "from", "to", "departureTime", "price", "currency"))
                            for o in ds.get_other_transports_by_travel_id(tid)],
        "activities": [_brief(e, ("id", "name", "date", "time", "category", "price", "currency"))
                       for e in expenses if e.get("kind") == "activity"],
        "purchases": [_brief(e, ("id", "name", "date", "category", "price", "currency"))
                      for e in expenses if e.get("kind") == "purchase"],
        "photoCount": len(ds.get_photos_by_travel_id(tid)),
        "planBlocks": len(((travel.get("plan") or {}).get("blocks") or [])) if isinstance(travel.get("plan"), dict) else 0,
        "planViewDays": len(mods.get("days") or []),
        "planBookings": [_brief(b, ("id", "title", "forDate", "buyDaysBefore", "opensDaysBefore", "due", "opens", "status"))
                         for b in (mods.get("bookings") or {}).get("items") or []],
    }
    return {k: v for k, v in out.items() if v not in ([], 0)}


def travel_index(user_id: int, selected: Optional[str], budget: int) -> List[dict]:
    """Every travel with its records (id and the fields that tell them apart), newest and nearest first.
    Far-away travels lose their record lists first when the budget runs out; their counts stay."""
    from .canonical import visited_cities
    from .data_service import get_data_service

    ds = get_data_service(user_id)
    today = date.today().isoformat()
    travels = list(ds.travels)
    entries = []
    for t in travels:
        entry = {"id": t.get("id"), "name": t.get("name"), "startDate": t.get("startDate"), "endDate": t.get("endDate"),
                 "countries": t.get("countries", []), "cities": visited_cities(t)}
        try:
            entry["records"] = _travel_records(ds, t)
        except Exception:  # pragma: no cover - one broken travel must not hide the rest
            entry["records"] = {}
        entries.append(entry)

    def distance(e: dict) -> Tuple[int, str]:
        if e["id"] == selected:
            return (0, "")
        start, end = e.get("startDate") or "", e.get("endDate") or ""
        if start <= today <= (end or start):
            return (1, "")
        return (2, str(abs((date.fromisoformat(start[:10]) - date.today()).days)).zfill(6) if len(start) >= 10 else "999999")

    order = sorted(entries, key=distance)
    total = _size(order)
    for entry in reversed(order):
        if total <= budget:
            break
        if entry["id"] == selected:
            continue
        records = entry.pop("records", {})
        entry["recordCounts"] = {k: (len(v) if isinstance(v, list) else v) for k, v in records.items()}
        total = _size(order)
    return sorted(order, key=lambda e: e.get("startDate") or "", reverse=True)


def _plan_state(travel: dict) -> Optional[dict]:
    plan = travel.get("plan")
    if not isinstance(plan, dict) or not plan.get("blocks"):
        return None
    blocks = []
    for b in plan["blocks"]:
        b = {k: v for k, v in b.items() if k not in ("sheet", "images")}
        if isinstance(b.get("md"), str) and len(b["md"]) > 6000:
            b["md"], b["truncated"] = b["md"][:6000], True
        blocks.append(b)
    for src, dst in zip(plan["blocks"], blocks):
        if src.get("type") == "sheet":
            sheet = src.get("sheet") or {}
            dst["sheet"] = {"rows": len(sheet.get("cells") or []), "note": "table kept as is; send this block as {id} only"}
        if src.get("type") == "image":
            dst["images"] = len(src.get("images") or [])
    return {"blocks": blocks}


def _view_state(travel: dict, budget: int) -> Optional[dict]:
    view = travel.get("planView")
    if not isinstance(view, dict):
        return None
    view = json.loads(json.dumps(view))
    view.pop("model", None)
    for day in (view.get("modules") or {}).get("days") or []:
        for item in day.get("items") or []:
            item.pop("path", None)
    if _size(view) > budget:
        for day in view["modules"].get("days") or []:
            for item in day.get("items") or []:
                for key in ("note", "schedule", "priceNote"):
                    item[key] = _cut(item.get(key), 200) if item.get(key) else item.get(key)
    return view


def _safe(read: Callable[[], Any], fallback: Any = None) -> Any:
    try:
        return read()
    except Exception:
        return fallback


def app_state(user_id: int, travel_id: Optional[str], is_admin: bool = False, budget: int = STATE_BUDGET) -> dict:
    """The application's current data, read now, for one draft."""
    from .. import instance
    from . import document_service, library_service, pool_service, recorder_service, reminder_service, trip_planner_service
    from .ai_editor_service import _get_travel_raw

    state: Dict[str, Any] = {"today": date.today().isoformat(), "mainCurrency": instance.main_currency(),
                             "homeTimezone": instance.home_timezone()}
    if is_admin:
        state["instance"] = _instance_before(Ctx(user_id, None, True), None, {})
    travel = _get_travel_raw(user_id, travel_id) if travel_id else None
    if travel:
        state["currentPlan"] = _plan_state(travel)
        state["currentPlanView"] = _view_state(travel, budget // 4)

    reminders = _safe(lambda: reminder_service.view(user_id)["items"], [])
    state["reminders"] = {
        "items": [_brief(r, ("id", "kind", "title", "text", "at", "status", "snoozedUntil", "travelId")) for r in reminders[:80]],
        "settings": _safe(lambda: _prefs_public(reminder_service.load_prefs(user_id))),
    }
    state["documents"] = _safe(lambda: [_doc_public(d) for d in document_service.list_for(user_id) if d.get("mine")], [])
    pending = _safe(lambda: pool_service._pending(user_id), [])
    state["pendingChanges"] = [{**{k: p.get(k) for k in ("id", "pool", "section", "action", "targetId", "title")},
                                "data": {k: _cut(v, 200) for k, v in (p.get("data") or {}).items()}} for p in pending[:60]]
    state["recordings"] = [_brief(r, ("id", "name", "travelId", "status", "startedAt", "endedAt", "noteCount"))
                           for r in _safe(lambda: recorder_service.list_recordings(user_id), [])[:40]]
    state["tripPlans"] = [{"id": p.get("id"), "title": (p.get("meta") or {}).get("title"), "startDate": (p.get("meta") or {}).get("startDate"),
                           "dayCount": p.get("dayCount"), "convertedTravelId": p.get("convertedTravelId")}
                          for p in _safe(lambda: trip_planner_service.list_plans(user_id), [])[:40]]
    library = {"summary": _safe(lambda: library_service.meta(user_id))}
    if travel_id:
        items, total = _safe(lambda: library_service.query_items(user_id, travel_id=travel_id, limit=150), ([], 0))
        library["selectedTravelFrames"] = {"total": total, "items": [
            _brief(i, ("id", "filename", "date", "location", "coordinates", "favorite", "hidden")) for i in items]}
    state["library"] = library
    used = _size(state)
    state["travels"] = travel_index(user_id, travel_id, max(20_000, budget - used))
    return state
