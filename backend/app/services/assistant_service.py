"""The Assistant: one conversation for everything the app does with AI.

A message (text, files) goes to the main AI slot with the whole application's
data, the conversation so far and counted facts of every trip. The model answers
in ``reply`` and may propose changes:

* changes of a trip's records (stays, transports, activities, purchases, photos,
  the trip itself, its summary) go to the pool of pending changes
  (``pool_service``), the same inbox forwarded e-mails land in, and wait there;
* changes of the rest of the app (plan scratchpad, plan view, reminders,
  documents, library, recordings, settings) wait in the message itself and are
  applied from the chat through ``ai_editor_service.apply_ai_draft``;
* ``tasks`` run what needs its own generator: a trip planned from one sentence
  (``trip_builder_service``), the trip's Plan (``plan_view_service``),
  the factual summary (``travel_summary_service``, the result goes to the inbox) and
  the analysis of a GPS recording (``recorder_service``, reviewed on its map).

Tasks run in a background thread; the message carries their state, the client
polls the thread while one is running. Nothing touches a trip before the person
accepts it, except the Plan (with the trip made for it), which can be undone here.
"""
from __future__ import annotations

import json
import threading
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Optional

from ..database import db
from . import ai_editor_service as editor
from . import pool_service, web_search
from .ai_app_sections import RECORD_SECTIONS

HISTORY_MESSAGES = 16
HISTORY_CHARS = 1500
TASK_KINDS = ("tripPlan", "planView", "summary", "analyzeRecording")
# A task that has been running this long died with the server.
TASK_TIMEOUT = timedelta(minutes=30)
_lock = threading.Lock()

RULES = """═══ ASSISTANT CHAT — read this before the output rules above apply ═══
You are the Assistant of this travel app, in a chat with its owner. Everything the
app does with AI goes through you: reading what the person sends (text, tickets,
bookings, receipts, screenshots, PDFs, GPX), changing data on request, adding
records, answering questions about their trips and preparing the trip's Plan.

Add these keys to the JSON object (besides travelId, summary, changes, warnings):
  "reply": Markdown in Polish, the message the person reads in the chat. Say briefly
           what you understood and what you propose, or answer the question. Proposed
           changes wait for approval in the inbox; never claim anything is saved.
  "tasks": [] or a list of jobs only a dedicated generator does (only when asked):
     {"kind": "tripPlan", "travelId": "<id of an existing trip>" | null, "planId": null, "request": {
         "destination": "...", "country": "...", "startDate": "YYYY-MM-DD", "endDate": "YYYY-MM-DD", "days": n,
         "travelers": n, "participants": ["names, only when known"], "pace": "spokojne|umiarkowane|intensywne",
         "interests": [], "mustSee": [], "avoid": [], "constraints": [], "budgetPerDayPln": n, "budgetTotalPln": n,
         "notes": "everything else that matters, also from attached files and earlier messages"}}
         plans a trip from the person's request: researches the destination, matches the programme to
         how they travel, writes it to the scratchpad and lays out the full day-by-day Plan. Use it
         whenever someone wants a trip planned or asks what to do on one: with travelId null it
         creates the trip (never add a "travel" change for it), with an existing trip it plans
         around its dates, flights and stays. Omit unknown fields. Turn "in April" or "a long weekend in
         May" into concrete future dates; without any hint pick a good season and the length they usually
         travel. Do not ask back about dates, budget or pace: assume, and list the assumptions in
         the reply, they can be corrected in the next message. Ask only when there is no
         destination to work with, and then suggest three that suit their history.
         planId lays out a stored proposal (appState.tripPlans) instead of making a new one.
         The job starts right after your reply: say that the trip (when new) and its Plan are being
         prepared now and can be undone here. There is no separate plan generator to mention.
     {"kind": "planView", "travelId": "...", "scope": "all" | "frame" | "day:YYYY-MM-DD", "instruction": "..."}
         builds the trip's day-by-day Plan from its scratchpad and records
         (frame = overview, bookings and tips; day = one day again). Use it to
         create the Plan from what is already written, or to redo it. instruction = what the
         person wants changed, in their words ("a calmer day, without museums"); omit it when they
         only want it laid out again. When the scratchpad is empty and they expect ideas,
         use tripPlan. For a small edit of one plan item or booking use the planView
         sections instead.
     {"kind": "summary", "travelId": "..."}
         writes the factual trip summary (one model call per city); it waits in
         the inbox for approval. Do not also emit a summary change.
     {"kind": "analyzeRecording", "recordingId": "..."}
         splits a GPS recording (appState.recordings) into stays and moves and
         proposes records; the person reviews them on the recording's map.

Questions: answer from the data in the context (knownTravels with their records,
travelFacts with counted totals per trip, appState). You may compare and add up
several trips. Quote numbers from the data, never estimate them; when something
is missing say so. Amounts in travelFacts are in the main currency (appState.mainCurrency).
Facts about the world (opening hours, prices, timetables) that the data lacks may come
from a web search when you have one; say which they are.
A pure question returns "changes": [] and "tasks": [].

Corrections: the person may correct an earlier proposal in the next message. When
it still waits (appState.pendingChanges), emit the corrected change with
"replaces": ["<id of the waiting proposal>"] instead of a second copy.

One draft changes one trip: set travelId to the trip the changes concern (choose it
from dates, places or names, or from the trip the person has open: selectedTravelId).
When a message concerns several trips, handle the first and say in the reply what
to send next. A new trip is a "travel" create change with travelId null.
"""


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def _new_id() -> str:
    return uuid.uuid4().hex[:12]


class AssistantError(ValueError):
    """Wrong request; the message is for the user."""


# ── storage ───────────────────────────────────────────────────────────────────

def _load(conn, user_id: int, thread_id: str) -> Optional[dict]:
    row = conn.execute("SELECT * FROM assistant_threads WHERE id=? AND user_id=?", (thread_id, user_id)).fetchone()
    if not row:
        return None
    return {"id": row["id"], "title": row["title"], "travelId": row["travel_id"], "createdAt": row["created_at"],
            "updatedAt": row["updated_at"], **json.loads(row["data"])}


def _save(conn, user_id: int, thread: dict) -> None:
    thread["updatedAt"] = _now()
    conn.execute(
        "INSERT INTO assistant_threads (id, user_id, title, travel_id, data, created_at, updated_at) VALUES (?,?,?,?,?,?,?) "
        "ON CONFLICT(id) DO UPDATE SET title=excluded.title, travel_id=excluded.travel_id, data=excluded.data, updated_at=excluded.updated_at",
        (thread["id"], user_id, thread.get("title") or "", thread.get("travelId"),
         json.dumps({"messages": thread.get("messages") or []}, ensure_ascii=False),
         thread.get("createdAt") or _now(), thread["updatedAt"]))


def _update(user_id: int, thread_id: str, change: Callable[[dict], None]) -> dict:
    with _lock, db() as conn:
        thread = _load(conn, user_id, thread_id)
        if thread is None:
            raise LookupError("Nie ma takiej rozmowy")
        change(thread)
        _save(conn, user_id, thread)
        return thread


def _message(thread: dict, message_id: str) -> dict:
    found = next((m for m in thread["messages"] if m["id"] == message_id), None)
    if found is None:
        raise AssistantError("Nie ma takiej wiadomości")
    return found


# ── reading ───────────────────────────────────────────────────────────────────

def list_threads(user_id: int) -> list[dict]:
    with db() as conn:
        rows = conn.execute("SELECT id, title, travel_id, created_at, updated_at, data FROM assistant_threads "
                            "WHERE user_id=? ORDER BY updated_at DESC", (user_id,)).fetchall()
    out = []
    for r in rows:
        messages = json.loads(r["data"]).get("messages") or []
        out.append({"id": r["id"], "title": r["title"], "travelId": r["travel_id"], "createdAt": r["created_at"],
                    "updatedAt": r["updated_at"], "messageCount": len(messages),
                    "busy": any(_running(m) for m in messages)})
    return out


def _running(message: dict) -> bool:
    return message.get("status") == "thinking" or any(t.get("status") in ("queued", "running") for t in message.get("tasks") or [])


def _expire(thread: dict) -> bool:
    """Mark work a restarted server can no longer finish."""
    limit = (datetime.now(timezone.utc) - TASK_TIMEOUT).isoformat()
    changed = False
    for m in thread["messages"]:
        if m.get("status") == "thinking" and (m.get("at") or "") < limit:
            m.update(status="error", error="Serwer przerwał odpowiedź. Wyślij wiadomość jeszcze raz.")
            changed = True
        for task in m.get("tasks") or []:
            if task.get("status") in ("queued", "running") and (task.get("startedAt") or m.get("at") or "") < limit:
                task.update(status="error", note="Zadanie zostało przerwane. Poproś o nie jeszcze raz.")
                changed = True
    return changed


def get_thread(user_id: int, thread_id: str) -> Optional[dict]:
    with _lock, db() as conn:
        thread = _load(conn, user_id, thread_id)
        if thread is None:
            return None
        if _expire(thread):
            _save(conn, user_id, thread)
        ids = [i for m in thread["messages"] for i in m.get("itemIds") or []]
        ids += [i for m in thread["messages"] for t in m.get("tasks") or [] for i in t.get("itemIds") or []]
        status = {}
        if ids:
            marks = ",".join("?" * len(ids))
            for row in conn.execute(f"SELECT id, status FROM change_items WHERE user_id=? AND id IN ({marks})", (user_id, *ids)):
                status[row["id"]] = row["status"] if row["status"] in ("pending", "applied", "rejected") else "replaced"
    thread["itemStatus"] = status
    return thread


# ── what the model sees besides the app's data ───────────────────────────────

def travel_facts(user_id: int) -> list[dict]:
    """Counted totals of every trip, so questions about money and distance across
    trips are answered from numbers, not from guesses."""
    from .data_service import get_data_service
    from .expense_aggregator import build_all_expenses

    ds = get_data_service(user_id)
    try:
        rows = build_all_expenses(ds.travels, ds.flights, ds.car_trips, ds.other_transports, ds.expense_items)
    except Exception:  # pragma: no cover - facts are a help, never a reason to fail
        rows = []
    cost: dict[str, dict[str, float]] = {}
    for row in rows:
        by = cost.setdefault(str(row.get("travelId") or ""), {})
        key = str(row.get("category") or "inne")
        by[key] = by.get(key, 0.0) + float(row.get("amountPln") or 0)
    km: dict[str, float] = {}
    legs: dict[str, int] = {}

    def add(records: list[dict], kind: str) -> None:
        for r in records:
            tid = str(r.get("travelId") or "")
            try:
                km[tid] = km.get(tid, 0.0) + float(r.get("distance") or 0)
            except (TypeError, ValueError):
                pass
            legs[f"{tid}:{kind}"] = legs.get(f"{tid}:{kind}", 0) + 1

    add(ds.flights, "flights")
    add(ds.car_trips, "carTrips")
    add(ds.other_transports, "otherTransports")
    out = []
    for t in ds.travels:
        tid = t.get("id")
        nights = 0
        for a in t.get("accommodation") or []:
            try:
                start = datetime.fromisoformat(str(a.get("actualCheckIn") or a.get("checkIn"))[:10])
                end = datetime.fromisoformat(str(a.get("actualCheckOut") or a.get("checkOut"))[:10])
                nights += max(0, (end - start).days)
            except (TypeError, ValueError):
                continue
        by = {k: round(v, 2) for k, v in (cost.get(tid) or {}).items()}
        out.append({
            "id": tid, "name": t.get("name"), "startDate": t.get("startDate"), "endDate": t.get("endDate"),
            "nights": nights, "costTotal": round(sum(by.values()), 2), "costByCategory": by,
            "transportKm": round(km.get(tid, 0.0)),
            "legs": {k: legs.get(f"{tid}:{k}", 0) for k in ("flights", "carTrips", "otherTransports")},
        })
    return out


def _history(thread: dict) -> str:
    lines = []
    for m in thread["messages"][-HISTORY_MESSAGES:]:
        if m["role"] == "user":
            files = f" [pliki: {', '.join(m.get('files') or [])}]" if m.get("files") else ""
            lines.append(f"Person: {(m.get('text') or '')[:HISTORY_CHARS]}{files}")
            continue
        text = (m.get("text") or m.get("error") or "")[:HISTORY_CHARS]
        proposed = [c.get("title") for c in m.get("proposals") or []]
        proposed += [c.get("title") for c in m.get("appChanges") or []]
        tasks = [f"{t['kind']} ({t.get('status')})" for t in m.get("tasks") or []]
        extra = (f" [proposed: {'; '.join(p for p in proposed if p)}]" if proposed else "") + (f" [tasks: {', '.join(tasks)}]" if tasks else "")
        lines.append(f"Assistant: {text}{extra}")
    return "\n".join(lines)


# ── sending ───────────────────────────────────────────────────────────────────

def create_thread(user_id: int, travel_id: Optional[str] = None, title: str = "") -> dict:
    thread = {"id": _new_id(), "title": title[:120], "travelId": travel_id or None, "messages": [], "createdAt": _now()}
    with _lock, db() as conn:
        _save(conn, user_id, thread)
    return thread


def _title_from(text: str, files: list[str]) -> str:
    first = " ".join((text or "").split())[:80]
    return first or (files[0] if files else "Nowa rozmowa")


def start_message(user_id: int, thread_id: Optional[str], text: str, files: list[str], travel_id: Optional[str]) -> tuple[dict, str]:
    """Store the person's message and a placeholder for the answer; the caller then runs :func:`answer`."""
    if not (text or "").strip() and not files:
        raise AssistantError("Napisz wiadomość albo dołącz plik.")
    thread_id = thread_id or create_thread(user_id, travel_id)["id"]
    answer_id = _new_id()

    def add(thread: dict) -> None:
        if any(_running(m) and m.get("status") == "thinking" for m in thread["messages"]):
            raise AssistantError("Poczekaj, aż Asystent odpowie na poprzednią wiadomość.")
        if not thread.get("title"):
            thread["title"] = _title_from(text, files)
        if travel_id:
            thread["travelId"] = travel_id
        thread["messages"].append({"id": _new_id(), "role": "user", "text": text, "files": files, "at": _now(),
                                   "travelId": travel_id or None})
        thread["messages"].append({"id": answer_id, "role": "assistant", "status": "thinking", "text": "", "at": _now()})

    return _update(user_id, thread_id, add), answer_id


def _clean_tasks(raw: Any, travel_id: Optional[str], text: str = "") -> list[dict]:
    tasks = []
    for t in raw if isinstance(raw, list) else []:
        if not isinstance(t, dict) or t.get("kind") not in TASK_KINDS:
            continue
        task = {"id": _new_id(), "kind": t["kind"], "status": "queued"}
        if t["kind"] == "analyzeRecording":
            if not t.get("recordingId"):
                continue
            task["recordingId"] = str(t["recordingId"])
        elif t["kind"] == "tripPlan":
            # null means a new trip, also while another one is open in the chat
            task["travelId"] = str(t["travelId"] or "") if "travelId" in t else (travel_id or "")
            task["request"] = {**(t["request"] if isinstance(t.get("request"), dict) else {}), "command": text.strip()[:4000]}
            if t.get("planId"):
                task["planId"] = str(t["planId"])
            if not task["travelId"] and not task.get("planId") and not str(task["request"].get("destination") or "").strip():
                continue
        else:
            task["travelId"] = str(t.get("travelId") or travel_id or "")
            if not task["travelId"]:
                continue
            if t["kind"] == "planView":
                scope = str(t.get("scope") or "all")
                task["scope"] = scope if scope in ("all", "frame") or scope.startswith("day:") else "all"
                if str(t.get("instruction") or "").strip():
                    task["instruction"] = str(t["instruction"]).strip()[:4000]
        tasks.append(task)
    return tasks[:4]


async def answer(user_id: int, thread_id: str, answer_id: str, text: str, uploads: list, purposes: list,
                 travel_id: Optional[str], is_admin: bool = False) -> dict:
    """Ask the model, file its proposals and start its tasks."""
    with db() as conn:
        thread = _load(conn, user_id, thread_id) or {"messages": []}
    # The history ends before the message being answered.
    past = {**thread, "messages": thread["messages"][:-2]}
    try:
        with web_search.collecting() as web:
            draft = await editor.create_ai_draft(
                user_id, "edit" if travel_id else "auto", travel_id, text, "replace", uploads, purposes, is_admin=is_admin,
                assistant={"rules": RULES, "history": _history(past),
                           "context": {"travelFacts": travel_facts(user_id), "selectedTravelId": travel_id}})
    except Exception as exc:  # the person sees why and can send again
        message = str(exc) or exc.__class__.__name__
        return _update(user_id, thread_id, lambda th: _message(th, answer_id).update(status="error", error=message))

    changes = draft.get("changes") or []
    records = [c for c in changes if c.get("section") in RECORD_SECTIONS]
    others = [c for c in changes if c.get("section") not in RECORD_SECTIONS]
    stored = pool_service.store(user_id, {**draft, "changes": records}, kind="assistant",
                                title=_title_from(text, [])) if records else None
    tasks = _clean_tasks(draft.get("tasks"), draft.get("travelId") or travel_id, text)
    reply = (draft.get("reply") or draft.get("summary") or "").strip()

    def fill(th: dict) -> None:
        m = _message(th, answer_id)
        m.update(
            status="done", text=reply, travelId=draft.get("travelId") or travel_id,
            warnings=[str(w) for w in draft.get("warnings") or []][:12],
            pool=stored and stored["pool"], itemIds=stored["itemIds"] if stored else [],
            proposals=[{"title": c.get("title") or "", "section": c.get("section"), "action": c.get("action")} for c in records],
            appChanges=[{**c, "status": "pending"} for c in others],
            appDraft={k: draft.get(k) for k in ("travelId", "attachments", "sessionId", "mode")} if others else None,
            tasks=tasks, sources=web.sources, webFailed=web.failed,
        )
        if not th.get("travelId") and draft.get("travelId"):
            th["travelId"] = draft.get("travelId")

    thread = _update(user_id, thread_id, fill)
    if tasks:
        threading.Thread(target=_run_tasks, args=(user_id, thread_id, answer_id), daemon=True).start()
    return thread


# ── tasks ─────────────────────────────────────────────────────────────────────

def _set_task(user_id: int, thread_id: str, message_id: str, task_id: str, **fields) -> None:
    def change(th: dict) -> None:
        for task in _message(th, message_id).get("tasks") or []:
            if task["id"] == task_id:
                task.update(fields)
    _update(user_id, thread_id, change)


def run_task(user_id: int, task: dict, progress: Optional[Callable[[str], None]] = None) -> dict:
    """Do one task; returns the fields to store on it. ``progress`` hears what is being done."""
    from . import plan_view_service, recorder_service, travel_summary_service, trip_builder_service

    if task["kind"] == "tripPlan":
        built = trip_builder_service.build(user_id, task.get("request") or {}, task.get("travelId") or None, task.get("planId"), progress)
        if built.get("error"):
            note = f"Program jest w brudnopisie, ale rozpisanie dni się nie udało: {built['error']}"
        elif built["created"]:
            note = f"Podróż utworzona, plan rozpisany na {built['days']} dni."
        else:
            note = f"Plan rozpisany na {built['days']} dni, program jest też w brudnopisie."
        return {"note": note, "travelId": built["travelId"], "planId": built["planId"], "canUndo": True}
    if task["kind"] == "planView":
        extra = {"instruction": task["instruction"]} if task.get("instruction") else {}
        view = plan_view_service.generate(user_id, task["travelId"], task.get("scope") or "all", **extra)
        days = len(((view or {}).get("modules") or {}).get("days") or [])
        return {"note": f"Plan zapisany ({days} dni). Poprzednią wersję można przywrócić.", "canUndo": True}
    if task["kind"] == "summary":
        summary = travel_summary_service.generate_summary(user_id, task["travelId"], "all")
        stored = pool_service.store(user_id, {"travelId": task["travelId"], "summary": "Podsumowanie podróży", "changes": [{
            "section": "summary", "action": "update", "title": "Podsumowanie podróży",
            "reason": "Opis podróży przygotowany z jej danych.", "data": summary}]}, kind="assistant", title="Podsumowanie podróży")
        return {"note": "Podsumowanie czeka w skrzynce.", "itemIds": stored["itemIds"], "pool": stored["pool"]}
    if task["kind"] == "analyzeRecording":
        rec = recorder_service.analyze(user_id, task["recordingId"], use_ai=True)
        count = len(((rec or {}).get("draft") or {}).get("items") or [])
        return {"note": f"Nagranie podzielone na {count} odcinków. Przejrzyj je na mapie.", "recordingId": task["recordingId"]}
    raise AssistantError("Nieznane zadanie")


def _run_tasks(user_id: int, thread_id: str, message_id: str) -> None:
    with db() as conn:
        thread = _load(conn, user_id, thread_id)
    for task in (_message(thread, message_id).get("tasks") or []) if thread else []:
        _set_task(user_id, thread_id, message_id, task["id"], status="running", startedAt=_now())
        try:
            result = run_task(user_id, task, lambda stage, tid=task["id"]: _set_task(user_id, thread_id, message_id, tid, note=stage))
            _set_task(user_id, thread_id, message_id, task["id"], status="done", finishedAt=_now(), **result)
        except Exception as exc:
            _set_task(user_id, thread_id, message_id, task["id"], status="error", note=str(exc) or exc.__class__.__name__)


def undo_task(user_id: int, thread_id: str, message_id: str, task_id: str) -> dict:
    from . import plan_view_service, trip_builder_service

    with db() as conn:
        thread = _load(conn, user_id, thread_id)
    if thread is None:
        raise LookupError("Nie ma takiej rozmowy")
    task = next((t for t in _message(thread, message_id).get("tasks") or [] if t["id"] == task_id), None)
    if not task or task["kind"] not in ("planView", "tripPlan") or not task.get("canUndo"):
        raise AssistantError("Tego nie można cofnąć")
    if task["kind"] == "tripPlan":
        try:
            removed = trip_builder_service.undo(user_id, task["planId"])["travelRemoved"]
        except ValueError as exc:
            raise AssistantError(str(exc))
        _set_task(user_id, thread_id, message_id, task_id, canUndo=False, travelId=None if removed else task["travelId"],
                  note="Podróż usunięta, sama propozycja została w planach." if removed else "Przywrócono plan i brudnopis sprzed zmiany.")
        return get_thread(user_id, thread_id)
    if plan_view_service.restore_previous(user_id, task["travelId"]) is None:
        raise AssistantError("Nie ma poprzedniej wersji planu")
    _set_task(user_id, thread_id, message_id, task_id, canUndo=False, note="Przywrócono poprzednią wersję planu.")
    return get_thread(user_id, thread_id)


# ── changes outside the trip's records ────────────────────────────────────────

def decide_app_changes(user_id: int, thread_id: str, message_id: str, ids: list[str], accept: bool, is_admin: bool = False) -> dict:
    with db() as conn:
        thread = _load(conn, user_id, thread_id)
    if thread is None:
        raise LookupError("Nie ma takiej rozmowy")
    message = _message(thread, message_id)
    waiting = {c["id"] for c in message.get("appChanges") or [] if c.get("status") == "pending"}
    chosen = [i for i in ids if i in waiting]
    if not chosen:
        raise AssistantError("Nie wybrano żadnej zmiany")
    if accept:
        draft = {**(message.get("appDraft") or {}), "changes": [c for c in message["appChanges"] if c["id"] in chosen]}
        editor.apply_ai_draft(user_id, draft, chosen, "replace", is_admin=is_admin)

    def mark(th: dict) -> None:
        for c in _message(th, message_id).get("appChanges") or []:
            if c["id"] in chosen:
                c["status"] = "applied" if accept else "rejected"
    _update(user_id, thread_id, mark)
    return get_thread(user_id, thread_id)


# ── tidying up ────────────────────────────────────────────────────────────────

def delete_thread(user_id: int, thread_id: str) -> bool:
    with _lock, db() as conn:
        return conn.execute("DELETE FROM assistant_threads WHERE id=? AND user_id=?", (thread_id, user_id)).rowcount > 0


def clear(user_id: int, recordings: bool = True) -> dict:
    """Forget the conversations and the raw logs of recordings already moved into
    trips. What was saved (records, the GPX of each transport) stays, and so do
    proposals that still wait."""
    from . import recorder_service

    with _lock, db() as conn:
        threads = conn.execute("DELETE FROM assistant_threads WHERE user_id=?", (user_id,)).rowcount
    removed = 0
    if recordings:
        for rec in recorder_service.list_recordings(user_id):
            if rec.get("status") == "applied" and recorder_service.delete_recording(user_id, rec["id"]):
                removed += 1
    return {"threads": threads, "recordings": removed}
