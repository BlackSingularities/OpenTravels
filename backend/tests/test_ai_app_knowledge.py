"""The AI editor knows the whole application and its current data, and stays that way.

These tests fail when something a person can change by hand is added without
telling the AI editor: a write endpoint, a table, a key read by a validator, an
option list. The fix is always the same: describe it in
``frontend/src/config/entityFields.ts`` (run ``node tools/gen_entity_schema.mjs``)
and give it a section in ``app/services/ai_app_sections.py`` (or list it there as
out of reach, with the reason).
"""
import ast
import inspect
import re
import textwrap
from pathlib import Path

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

from app import instance
from app.main import app
from app.services import ai_app_sections as sections
from app.services import ai_editor_service as editor
from app.services import app_schema
from app.services import document_service, library_service, plan_view_service, recorder_service, reminder_service
from app.services import travel_plan_service

ROOT = Path(__file__).resolve().parents[1]


# ── the shape of the app ──────────────────────────────────────────────────────

def test_every_section_has_descriptors_storage_and_a_handler():
    described = set(app_schema.sections())
    assert editor.AI_SECTIONS == described, "entityFields.ts and the AI editor's sections differ"
    assert set(app_schema.STORAGE) == described
    assert set(sections.SECTIONS) == described - editor.RECORD_SECTIONS
    prompt = editor._schema_instruction("edit", "replace")
    for name in described:
        assert f'section "{name}"' in prompt
    for name in sections.SECTIONS:
        assert f"- {name} [" in prompt


def _options(section: str, path: str) -> list:
    fields = app_schema.sections()[section]["fields"]
    *parents, last = path.split("/")
    for parent in parents:
        fields = next(f for f in fields if f["key"] == parent)["itemFields"]
    return next(f for f in fields if f["key"] == last)["options"]


@pytest.mark.parametrize("section,path,values", [
    ("planItem", "kind", plan_view_service.ITEM_KINDS),
    ("planItem", "mode", plan_view_service.MODES),
    ("planItem", "status", plan_view_service.STATUSES),
    ("planView", "tips/tone", plan_view_service.TONES),
    ("plan", "blocks/type", travel_plan_service.BLOCK_TYPES),
    ("plan", "blocks/tone", travel_plan_service.CALLOUT_TONES),
    ("plan", "blocks/places/kind", travel_plan_service.PLACE_KINDS),
    ("plan", "blocks/legs/options/mode", travel_plan_service.TRANSPORT_MODES),
    ("document", "kind", document_service.KINDS),
    ("reminder", "status", reminder_service.STATUSES),
    ("instance", "language", instance.LANGUAGES),
])
def test_option_lists_match_the_validators(section, path, values):
    assert _options(section, path) == list(values)


def _documented(section: str) -> set:
    keys: set = set()

    def walk(fields):
        for f in fields:
            keys.update(f["key"].split("."))
            walk(f.get("itemFields") or [])
    walk(app_schema.sections()[section]["fields"])
    return keys


def _read_keys(*funcs) -> set:
    """String keys a validator reads from its input: x.get("k"), raw["k"], `for key in ("k", …)`."""
    keys: set = set()
    for func in funcs:
        tree = ast.parse(textwrap.dedent(inspect.getsource(func)))
        for node in ast.walk(tree):
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "get" \
                    and node.args and isinstance(node.args[0], ast.Constant) and isinstance(node.args[0].value, str):
                keys.add(node.args[0].value)
            elif isinstance(node, ast.Subscript) and isinstance(node.value, ast.Name) and node.value.id in ("raw", "body", "patch") \
                    and isinstance(node.slice, ast.Constant) and isinstance(node.slice.value, str):
                keys.add(node.slice.value)
            elif isinstance(node, ast.For) and isinstance(node.iter, ast.Tuple):
                for el in node.iter.elts:
                    first = el.elts[0] if isinstance(el, ast.Tuple) and el.elts else el
                    if isinstance(first, ast.Constant) and isinstance(first.value, str):
                        keys.add(first.value)
    return keys


# keys a validator reads that are server bookkeeping, not something to edit
_INTERNAL = {"modules", "items", "updatedAt", "generatedAt", "model", "author", "sources", "url", "caption", "token", "cells"}


@pytest.mark.parametrize("section,keys", [
    ("planItem", lambda: _read_keys(plan_view_service.clean_item)),
    ("planBooking", lambda: _read_keys(plan_view_service._clean_booking)),
    ("planDay", lambda: _read_keys(plan_view_service._clean_day)),
    ("planView", lambda: _read_keys(plan_view_service.clean_view, plan_view_service._clean_party) - {"days", "bookings"}),
    ("plan", lambda: _read_keys(travel_plan_service._clean_block, travel_plan_service._day_row, travel_plan_service._place,
                                travel_plan_service._option, travel_plan_service._leg)),
    ("document", lambda: _read_keys(document_service._clean) | set(document_service.TEXTS)),
    ("reminderSettings", lambda: _read_keys(reminder_service.save_prefs)),
    ("recording", lambda: set(recorder_service._PATCHABLE)),
    ("libraryItem", lambda: set(library_service.BULK_FIELDS)),
    ("instance", lambda: {k for k, v in sections.INSTANCE_KEYS.items()}),
])
def test_every_key_a_validator_reads_is_described(section, keys):
    missing = keys() - _documented(section) - _INTERNAL
    assert not missing, f"{section}: describe {sorted(missing)} in entityFields.ts"


def test_every_instance_setting_is_reachable_or_excluded():
    assert set(instance.DEFAULTS) == set(sections.INSTANCE_KEYS.values()) | sections.INSTANCE_EXCLUDED


def test_every_write_endpoint_is_covered():
    prefixes = sorted(sections.WRITE_ROUTES, key=len, reverse=True)
    uncovered, used = [], set()
    for route in app.routes:
        if not isinstance(route, APIRoute) or not route.methods & {"POST", "PUT", "PATCH", "DELETE"}:
            continue
        hit = next((p for p in prefixes if route.path == p or route.path.startswith(p.rstrip("/") + "/")), None)
        if hit:
            used.add(hit)
        else:
            uncovered.append(f"{sorted(route.methods)} {route.path}")
    assert not set(prefixes) - used, f"WRITE_ROUTES lists endpoints that no longer exist: {sorted(set(prefixes) - used)}"
    assert not uncovered, "add these to ai_app_sections.WRITE_ROUTES (a section, or '- reason'):\n" + "\n".join(uncovered)
    for target in sections.WRITE_ROUTES.values():
        if not target.startswith("-"):
            named = {w.strip() for w in re.split(r"[,+()/]", target)} & editor.AI_SECTIONS
            assert named, f"WRITE_ROUTES names no known section: {target}"


def test_every_table_is_covered():
    tables = set()
    for path in (ROOT / "app").rglob("*.py"):
        tables |= set(re.findall(r"CREATE TABLE IF NOT EXISTS (\w+)", path.read_text(encoding="utf-8")))
    assert tables, "no tables found"
    assert not tables - set(sections.TABLES), f"add to ai_app_sections.TABLES: {sorted(tables - set(sections.TABLES))}"


# ── the current data, and changes to it ───────────────────────────────────────

@pytest.fixture(autouse=True)
def _leave_no_trace():
    """The session's database is shared: take back every travel, document and setting a test made."""
    from app.database import db
    from app.services import editor_service

    with db() as conn:
        travels = {(r["user_id"], r["id"]) for r in conn.execute("SELECT user_id, id FROM travels")}
        docs = {r["id"] for r in conn.execute("SELECT id FROM documents")}
        prefs = conn.execute("SELECT user_id, data FROM reminder_prefs").fetchall()
    keep = instance.get("backup_keep")
    yield
    with db() as conn:
        new_travels = [(r["user_id"], r["id"]) for r in conn.execute("SELECT user_id, id FROM travels") if (r["user_id"], r["id"]) not in travels]
        new_docs = [r["id"] for r in conn.execute("SELECT id FROM documents") if r["id"] not in docs]
        conn.execute("DELETE FROM reminder_prefs")
        conn.executemany("INSERT INTO reminder_prefs (user_id, data) VALUES (?, ?)", [(p["user_id"], p["data"]) for p in prefs])
        conn.executemany("DELETE FROM documents WHERE id=?", [(d,) for d in new_docs])
    for user_id, travel_id in new_travels:
        editor_service.delete_travel(user_id, travel_id)
    instance.save({"backup_keep": keep})

def _h(token):
    return {"Authorization": f"Bearer {token}"}


def _uid(client, token):
    return client.get("/api/auth/me", headers=_h(token)).json()["id"]


def _trip(client, token):
    h = _h(token)
    tid = client.post("/api/editor/travels", json={"name": "Rzym AI", "startDate": "2031-05-10", "endDate": "2031-05-12"}, headers=h).json()["id"]
    client.put(f"/api/editor/travels/{tid}/plan", json={"blocks": [
        {"id": "b1", "type": "text", "md": "Pierwszy"}, {"id": "b2", "type": "checklist", "items": [{"id": "c1", "text": "Paszport"}]},
    ]}, headers=h)
    client.put(f"/api/editor/travels/{tid}/plan-view", json={"modules": {
        "days": [{"date": "2031-05-11", "items": [{"id": "it1", "kind": "sight", "title": "Koloseum", "time": "10:00"}]}],
        "bookings": {"items": [{"id": "bk1", "title": "Bilety do Koloseum", "forDate": "2031-05-11", "due": "2031-01-02"}]},
    }}, headers=h)
    return tid


def test_context_carries_the_whole_app_and_stays_bounded(client: TestClient, admin_token: str):
    uid = _uid(client, admin_token)
    tid = _trip(client, admin_token)
    ctx = editor._read_context(uid, tid, "edit", is_admin=True)
    state = ctx["appState"]
    assert state["currentPlanView"]["modules"]["bookings"]["items"][0]["id"] == "bk1"
    assert [b["id"] for b in state["currentPlan"]["blocks"]] == ["b1", "b2"]
    assert {"reminders", "documents", "pendingChanges", "library", "recordings", "tripPlans", "instance"} <= set(state)
    mine = next(t for t in ctx["knownTravels"] if t["id"] == tid)
    assert mine["records"]["planBookings"][0]["title"] == "Bilety do Koloseum"
    small = sections.app_state(uid, tid, True, budget=30_000)
    assert len(str(small["travels"])) < 60_000
    # mail drafts keep the old, small context
    assert "appState" not in editor._read_context(uid, tid, "edit", full=False)


def test_booking_deadline_follows_the_visit_day(client: TestClient, admin_token: str):
    uid = _uid(client, admin_token)
    tid = _trip(client, admin_token)
    draft = {"travelId": tid, "changes": [{
        "id": "c1", "section": "planBooking", "action": "update", "targetId": "bk1",
        "data": {"buyDaysBefore": 3, "opensDaysBefore": 30},
    }]}
    assert editor.validate_ai_draft(uid, draft)["valid"]
    editor.apply_ai_draft(uid, draft, ["c1"], "replace")
    booking = plan_view_service.get_view(uid, tid)["modules"]["bookings"]["items"][0]
    assert booking["due"] == "2031-05-08" and booking["opens"] == "2031-04-11"


def test_plan_items_days_and_scratchpad(client: TestClient, admin_token: str):
    uid = _uid(client, admin_token)
    tid = _trip(client, admin_token)
    draft = {"travelId": tid, "changes": [
        {"id": "a", "section": "planItem", "action": "update", "targetId": "it1", "data": {"date": "2031-05-12", "time": "09:00"}},
        {"id": "b", "section": "planItem", "action": "create", "data": {"date": "2031-05-11", "title": "Forum", "kind": "sight"}},
        {"id": "c", "section": "planView", "action": "update", "data": {"tips": [{"tone": "warn", "text": "Woda"}]}},
        {"id": "d", "section": "plan", "action": "update", "data": {"blocks": [{"id": "b2"}, {"id": "b1", "md": "Zmieniony"}]}},
    ]}
    assert editor.validate_ai_draft(uid, draft)["valid"]
    editor.apply_ai_draft(uid, draft, ["a", "b", "c", "d"], "replace")
    view = plan_view_service.get_view(uid, tid)
    days = {d["date"]: [i["title"] for i in d["items"]] for d in view["modules"]["days"]}
    assert days == {"2031-05-11": ["Forum"], "2031-05-12": ["Koloseum"]}
    assert view["modules"]["tips"]["items"][0]["text"] == "Woda"
    plan = editor._get_travel_raw(uid, tid)["plan"]
    assert [b["id"] for b in plan["blocks"]] == ["b2", "b1"]
    assert plan["blocks"][0]["items"][0]["text"] == "Paszport" and plan["blocks"][1]["md"] == "Zmieniony"


def test_bad_plan_change_is_caught_before_anything_is_saved(client: TestClient, admin_token: str):
    uid = _uid(client, admin_token)
    tid = _trip(client, admin_token)
    draft = {"travelId": tid, "changes": [
        {"id": "a", "section": "planBooking", "action": "update", "targetId": "nope", "data": {"title": "x"}},
        {"id": "b", "section": "planBooking", "action": "create", "data": {"detail": "bez tytułu"}},
        {"id": "c", "section": "reminder", "action": "create", "data": {"status": "done"}},
    ]}
    result = editor.validate_ai_draft(uid, draft)
    assert not result["valid"] and len(result["errors"]) == 3


def test_documents_settings_and_global_changes_need_no_travel(client: TestClient, admin_token: str):
    uid = _uid(client, admin_token)
    doc_id = document_service.save(uid, {"name": "Paszport", "kind": "passport", "number": "AB1234567", "expires": "2032-01-01"})
    ctx = editor._read_context(uid, None, "auto", is_admin=True)
    shown = next(d for d in ctx["appState"]["documents"] if d["id"] == doc_id)
    assert shown["number"] == "•••567"
    draft = {"travelId": None, "changes": [
        {"id": "d", "section": "document", "action": "update", "targetId": doc_id, "data": {"number": "•••567", "expires": "2033-02-02"}},
        {"id": "r", "section": "reminderSettings", "action": "update",
         "data": {"kinds": {"ticket": {"lead": 48}}, "checkin": [{"airline": "FR", "hours": 48}]}},
    ]}
    assert editor.validate_ai_draft(uid, draft)["valid"]
    editor.apply_ai_draft(uid, draft, ["d", "r"], "replace")
    stored = document_service._own(uid, doc_id)
    assert stored["number"] == "AB1234567" and stored["expires"] == "2033-02-02"
    prefs = reminder_service.load_prefs(uid)
    assert prefs["kinds"]["ticket"]["lead"] == 48 and prefs["checkin"] == {"FR": 48}
    assert prefs["kinds"]["payment"]["on"] is True


def test_instance_settings_are_for_the_administrator_only(client: TestClient, admin_token: str):
    uid = _uid(client, admin_token)
    draft = {"travelId": None, "changes": [{"id": "i", "section": "instance", "action": "update", "data": {"backupKeep": 20}}]}
    assert not editor.validate_ai_draft(uid, draft, is_admin=False)["valid"]
    bad = {"travelId": None, "changes": [{"id": "i", "section": "instance", "action": "update", "data": {"currency": "euro"}}]}
    assert not editor.validate_ai_draft(uid, bad, is_admin=True)["valid"]
    assert editor.validate_ai_draft(uid, draft, is_admin=True)["valid"]
    editor.apply_ai_draft(uid, draft, ["i"], "replace", is_admin=True)
    assert instance.get("backup_keep") == "20"
