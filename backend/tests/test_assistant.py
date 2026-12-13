"""The Assistant: conversation, proposals into the inbox, app changes from the chat, tasks, clearing."""
import asyncio

import pytest

from app.services import ai_editor_service, assistant_service as svc, editor_service, pool_service, recorder_service

UID = 1


@pytest.fixture
def trip(client, admin_token):
    travel_id = editor_service.create_travel(UID, {"name": "Porto", "startDate": "2031-06-01", "endDate": "2031-06-05", "countries": ["Portugalia"]})
    editor_service.add_accommodation(UID, travel_id, {"name": "Casa", "city": "Porto", "checkIn": "2031-06-01T15:00",
                                                      "checkOut": "2031-06-05T11:00", "price": 400, "currency": "PLN"})
    yield travel_id
    svc.clear(UID, recordings=False)
    editor_service.delete_travel(UID, travel_id)


def model(monkeypatch, *answers):
    """Stand in for the AI: each call returns the next answer and records what it saw."""
    seen = []

    async def fake(user_id, mode, travel_id, prompt, apply_policy, files, purposes=None, incoming=None, is_admin=False, assistant=None):
        seen.append({"prompt": prompt, "travelId": travel_id, "assistant": assistant})
        return {"travelId": travel_id, "summary": "", "warnings": [], "tasks": [], "changes": [], **answers[len(seen) - 1]}

    monkeypatch.setattr(ai_editor_service, "create_ai_draft", fake)
    return seen


def say(text, thread_id=None, travel_id=None):
    thread, answer_id = svc.start_message(UID, thread_id, text, [], travel_id)
    asyncio.run(svc.answer(UID, thread["id"], answer_id, text, [], [], travel_id))
    return svc.get_thread(UID, thread["id"])


def test_question_is_answered_with_facts_and_history(trip, monkeypatch):
    seen = model(monkeypatch, {"reply": "Nocleg kosztował 400 zł."}, {"reply": "To 4 noce."})
    thread = say("Ile kosztował nocleg w Porto?")
    assert thread["title"] == "Ile kosztował nocleg w Porto?"
    assert [m["role"] for m in thread["messages"]] == ["user", "assistant"]
    assert thread["messages"][1]["status"] == "done"
    assert thread["messages"][1]["text"] == "Nocleg kosztował 400 zł."
    facts = next(f for f in seen[0]["assistant"]["context"]["travelFacts"] if f["id"] == trip)
    assert facts["nights"] == 4 and facts["costTotal"] == 400
    say("A ile nocy?", thread["id"])
    assert "Nocleg kosztował 400 zł." in seen[1]["assistant"]["history"]
    assert "Ile kosztował nocleg" in seen[1]["assistant"]["history"]


def test_record_changes_wait_in_the_inbox(trip, monkeypatch):
    model(monkeypatch, {"travelId": trip, "reply": "Dodaję lot.", "changes": [
        {"id": "c1", "section": "flight", "action": "create", "title": "Lot do Porto", "data": {"flightNumber": "TP1", "departureTime": "2031-06-01T08:00"}}]})
    thread = say("Dodaj lot TP1 1 czerwca o 8:00")
    answer = thread["messages"][1]
    assert answer["pool"] == trip and len(answer["itemIds"]) == 1
    assert thread["itemStatus"] == {answer["itemIds"][0]: "pending"}
    assert answer["proposals"][0]["title"] == "Lot do Porto"
    view = next(p for p in pool_service.overview(UID)["pools"] if p["id"] == trip)
    pool_service.apply(UID, trip, {i["id"]: i["revision"] for i in view["items"]})
    assert svc.get_thread(UID, thread["id"])["itemStatus"][answer["itemIds"][0]] == "applied"


def test_app_changes_are_applied_from_the_chat(trip, monkeypatch):
    model(monkeypatch, {"travelId": trip, "reply": "Dodaję przypomnienie.", "changes": [
        {"id": "r1", "section": "reminder", "action": "create", "title": "Odprawa", "data": {"title": "Odprawa", "at": "2031-05-31T08:00"}}]})
    thread = say("Przypomnij mi o odprawie")
    answer = thread["messages"][1]
    assert answer["itemIds"] == [] and answer["appChanges"][0]["status"] == "pending"
    calls = []
    monkeypatch.setattr(ai_editor_service, "apply_ai_draft", lambda uid, draft, ids, policy, is_admin=False: calls.append((draft, ids)))
    thread = svc.decide_app_changes(UID, thread["id"], answer["id"], ["r1"], True)
    assert calls[0][1] == ["r1"] and calls[0][0]["changes"][0]["section"] == "reminder"
    assert thread["messages"][1]["appChanges"][0]["status"] == "applied"
    with pytest.raises(svc.AssistantError):
        svc.decide_app_changes(UID, thread["id"], answer["id"], ["r1"], False)


def test_tasks_run_and_summary_lands_in_the_inbox(trip, monkeypatch):
    model(monkeypatch, {"travelId": trip, "reply": "Piszę podsumowanie.", "tasks": [
        {"kind": "summary", "travelId": trip}, {"kind": "nonsense"}, {"kind": "planView", "scope": "day:2031-06-02"}]})
    monkeypatch.setattr(svc.threading, "Thread", lambda target, args, daemon: type("T", (), {"start": lambda self: target(*args)})())
    from app.services import plan_view_service, travel_summary_service
    monkeypatch.setattr(travel_summary_service, "generate_summary", lambda uid, tid, scope: {"headline": "Porto w czerwcu"})
    monkeypatch.setattr(plan_view_service, "generate", lambda uid, tid, scope: {"modules": {"days": [{"date": "2031-06-02"}]}})
    thread = say("Napisz podsumowanie i popraw plan na 2 czerwca")
    tasks = thread["messages"][1]["tasks"]
    assert [t["kind"] for t in tasks] == ["summary", "planView"]
    assert tasks[1]["travelId"] == trip and tasks[1]["scope"] == "day:2031-06-02"
    assert all(t["status"] == "done" for t in tasks)
    assert thread["itemStatus"][tasks[0]["itemIds"][0]] == "pending"
    assert tasks[1]["canUndo"] is True


def test_failed_answer_is_shown_and_clear_forgets(trip, monkeypatch):
    async def broken(*a, **k):
        raise RuntimeError("Brak klucza")
    monkeypatch.setattr(ai_editor_service, "create_ai_draft", broken)
    thread = say("Cześć")
    assert thread["messages"][1]["status"] == "error" and thread["messages"][1]["error"] == "Brak klucza"
    with pytest.raises(svc.AssistantError):
        svc.start_message(UID, thread["id"], "  ", [], None)
    rec = recorder_service.create_recording(UID, {"name": "Spacer"})
    recorder_service.update_recording(UID, rec["id"], {"status": "applied"})
    with svc.db() as conn:
        import json as _j
        row = conn.execute("SELECT data FROM recordings WHERE id=?", (rec["id"],)).fetchone()
        blob = _j.loads(row["data"])
        blob["status"] = "applied"
        conn.execute("UPDATE recordings SET data=? WHERE id=?", (_j.dumps(blob), rec["id"]))
    result = svc.clear(UID)
    assert result["threads"] >= 1 and result["recordings"] >= 1
    assert svc.list_threads(UID) == []
    assert recorder_service.get_recording(UID, rec["id"]) is None


def test_api_answers_in_the_background(client, admin_token, trip, monkeypatch):
    model(monkeypatch, {"reply": "Gotowe."})
    headers = {"Authorization": f"Bearer {admin_token}"}
    res = client.post("/api/assistant/messages", data={"text": "Hej", "travel_id": trip}, headers=headers)
    assert res.status_code == 200, res.text
    thread = client.get(f"/api/assistant/threads/{res.json()['id']}", headers=headers).json()
    assert thread["messages"][-1]["text"] == "Gotowe."
    assert client.get("/api/assistant/threads", headers=headers).json()[0]["id"] == thread["id"]
    assert client.post("/api/assistant/clear", headers=headers).json()["threads"] >= 1


def test_server_notes_follow_the_client_language(client, admin_token, trip):
    headers = {"Authorization": f"Bearer {admin_token}"}
    thread, answer_id = svc.start_message(UID, None, "Cześć", [], None)
    svc._update(UID, thread["id"], lambda th: svc._message(th, answer_id).update(
        status="done", text="Gotowe", tasks=[{"id": "x", "kind": "planView", "status": "done", "note": "Plan zapisany (5 dni). Poprzednią wersję można przywrócić."}]))
    note = lambda lang: client.get(f"/api/assistant/threads/{thread['id']}", headers={**headers, "Accept-Language": lang}).json()["messages"][1]["tasks"][0]["note"]
    assert note("en") == "Plan saved (5 days). The previous version can be restored."
    assert note("pl").startswith("Plan zapisany (5 dni)")
