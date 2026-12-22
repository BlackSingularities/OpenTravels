"""A trip planned from one sentence: proposal → scratchpad → day-by-day Plan, and back."""
import json

import pytest

from app.services import assistant_service, editor_service, plan_view_service as pv, travel_plan_service
from app.services import trip_builder_service as svc
from app.services import trip_planner_service as planner

UID = 1
PLAN = {
    "meta": {"title": "Tokio i Kioto", "destination": {"country": "Japonia", "cities": ["Tokio", "Kioto"]}, "startDate": "2035-04-02", "currency": "JPY", "themes": ["świątynie"]},
    "overview": {"pitch": "Dwa miasta, spokojne tempo.", "whyItFitsYou": ["Lubisz muzea"]},
    "itinerary": [
        {"day": 1, "city": "Tokio", "theme": "Asakusa", "blocks": [
            {"time": "10:00", "name": "Sensō-ji", "description": "Najstarsza świątynia miasta.", "durationMin": 90},
            {"partOfDay": "wieczór", "name": "Shibuya", "costEstimate": 2200, "bookingNeeded": True}],
         "transportLegs": [{"from": "Haneda", "to": "Asakusa", "mode": "train", "durationMin": 45, "costEstimate": 600}],
         "meals": [{"type": "obiad", "suggestion": "ramen"}]},
        {"day": 2, "city": "Kioto", "blocks": ["zły wpis", {"time": "09:00", "name": "Fushimi Inari", "description": ["brama", "torii"]}]},
    ],
    "practical": {"visa": None, "power": {"plug": "A", "voltage": "100 V"}, "safety": "bezpiecznie"},
    "checklist": [{"when": "Miesiąc przed", "items": [{"text": "Bilety na Shibuya Sky"}, "Karta Suica"]}],
}


@pytest.fixture
def ai(client, admin_token, monkeypatch):
    """The planner and the day layout without a model; records what they were asked."""
    seen = {"requests": [], "views": []}

    def generate_plan(user_id, request):
        seen["requests"].append(request)
        plan = {**json.loads(json.dumps(PLAN)), "request": request}
        planner.save_plan(user_id, plan)
        return plan

    def generate(user_id, travel_id, scope="all", instruction="", **_):
        with svc.db() as conn:
            travel = pv._load(conn, user_id, travel_id)
        seen["views"].append({"scratch": pv.scratchpad_text(travel), "instruction": instruction})
        return pv.save_view(user_id, travel_id, {"modules": {"days": [
            {"date": d, "items": [{"kind": "sight", "title": "Punkt"}]} for d in pv.trip_facts(user_id, travel_id)["travel"]["days"]]}}, keep_previous=True)

    monkeypatch.setattr(planner, "generate_plan", generate_plan)
    monkeypatch.setattr(pv, "generate", generate)
    return seen


def travel_of(travel_id):
    with svc.db() as conn:
        return pv._load(conn, UID, travel_id)


def test_new_trip_from_a_request_and_undo(ai):
    stages = []
    out = svc.build(UID, {"destination": "Japonia", "participants": ["Ola", "Jan"], "command": "Zaplanuj Japonię w kwietniu"}, progress=stages.append)
    travel = travel_of(out["travelId"])
    assert out["created"] and out["days"] == 2 and stages == [svc.STAGE_RESEARCH, svc.STAGE_DAYS]
    assert (travel["name"], travel["startDate"], travel["endDate"], travel["participants"]) == ("Tokio i Kioto", "2035-04-02", "2035-04-03", ["Ola", "Jan"])
    assert travel["visitedCities"][1] == {"country": "Japonia", "city": "Kioto", "dates": ["2035-04-03"]}
    blocks = travel["plan"]["blocks"]
    assert all(b["id"].startswith("aip-") for b in blocks)
    rows = next(b for b in blocks if b["type"] == "days")["rows"]
    assert {"2035-04-02", "2035-04-03"} == {r["date"] for r in rows}
    assert any(r["place"] == "Haneda → Asakusa" and "45 min" in r["description"] for r in rows)
    assert any(r["place"] == "Shibuya" and r["time"] == "" and "wymaga rezerwacji" in r["description"] for r in rows)
    assert "Sensō-ji" in ai["views"][0]["scratch"] and ai["views"][0]["instruction"] == "Zaplanuj Japonię w kwietniu"
    assert planner.get_plan(UID, out["planId"])["convertedTravelId"] == out["travelId"]
    assert svc.undo(UID, out["planId"]) == {"travelRemoved": True}
    with pytest.raises(LookupError):
        travel_of(out["travelId"])
    assert planner.get_plan(UID, out["planId"])["convertedTravelId"] is None
    planner.delete_plan(UID, out["planId"])


def test_trip_with_other_records_is_not_removed_by_undo(ai):
    out = svc.build(UID, {"destination": "Japonia"})
    editor_service.create_expense_item(UID, out["travelId"], {"kind": "activity", "name": "Własny wpis", "date": "2035-04-02"})
    with pytest.raises(ValueError):
        svc.undo(UID, out["planId"])
    editor_service.delete_travel(UID, out["travelId"])
    planner.delete_plan(UID, out["planId"])


def test_existing_trip_keeps_dates_notes_and_facts(ai):
    tid = editor_service.create_travel(UID, {"name": "Japonia", "startDate": "2036-05-10", "endDate": "2036-05-11", "countries": ["Japonia"], "participants": ["Ola"]})
    editor_service.add_accommodation(UID, tid, {"name": "Hotel", "city": "Tokio", "checkIn": "2036-05-10T15:00", "checkOut": "2036-05-11T10:00"})
    editor_service.save_travel_plan(UID, tid, {"notes": "Chcę zobaczyć Nikkō", "days": []})  # a plan from before blocks
    first = svc.build(UID, {"startDate": "2040-01-01"}, tid)
    request = ai["requests"][0]
    assert (request["startDate"], request["endDate"], request["days"]) == ("2036-05-10", "2036-05-11", 2)
    assert request["destination"] == "Japonia" and request["tripFacts"]["stays"][0]["name"] == "Hotel"
    travel = travel_of(tid)
    assert travel["plan"]["blocks"][0]["md"] == "Chcę zobaczyć Nikkō" and travel["startDate"] == "2036-05-10"
    count = len(travel["plan"]["blocks"])
    second = svc.build(UID, {}, tid)
    assert len(travel_of(tid)["plan"]["blocks"]) == count  # replaced, not doubled
    svc.undo(UID, second["planId"])
    assert len(travel_of(tid)["plan"]["blocks"]) == count and travel_of(tid)["planView"]
    svc.undo(UID, first["planId"])
    travel = travel_of(tid)
    assert [b["md"] for b in travel["plan"]["blocks"]] == ["Chcę zobaczyć Nikkō"] and "planView" not in travel
    editor_service.delete_travel(UID, tid)
    for plan in (first, second):
        planner.delete_plan(UID, plan["planId"])


def test_failed_layout_keeps_the_programme(ai, monkeypatch):
    def broken(*a, **k):
        raise RuntimeError("Model nie odpowiada")
    monkeypatch.setattr(pv, "generate", broken)
    done = assistant_service.run_task(UID, {"kind": "tripPlan", "travelId": "", "request": {"destination": "Japonia"}})
    assert "Model nie odpowiada" in done["note"] and travel_of(done["travelId"])["plan"]["blocks"]
    svc.undo(UID, done["planId"])
    planner.delete_plan(UID, done["planId"])


def test_assistant_task_shapes():
    clean = assistant_service._clean_tasks
    new = clean([{"kind": "tripPlan", "travelId": None, "request": {"destination": "Japonia"}}], "otwarta", "Zaplanuj Japonię")[0]
    assert new["travelId"] == "" and new["request"]["command"] == "Zaplanuj Japonię"
    assert clean([{"kind": "tripPlan", "request": {}}], "otwarta", "x")[0]["travelId"] == "otwarta"
    assert clean([{"kind": "tripPlan", "travelId": None, "request": {}}], None, "x") == []
    assert clean([{"kind": "planView", "scope": "day:2035-04-02", "instruction": " luźniej "}], "t")[0]["instruction"] == "luźniej"


def test_days_that_did_not_fit_are_asked_for(monkeypatch):
    asked = []

    def complete(system, prompt, **_):
        asked.append(prompt)
        return {"itinerary": [{"day": 1, "city": f"M{len(asked)}-{i}"} for i in range(10)]}, "m"

    monkeypatch.setattr(planner, "complete_json", complete)
    plan = {"itinerary": [{"day": 1, "city": "A"}, {"day": 2, "city": "B"}]}
    planner._add_missing_days(UID, plan, {"destination": "X"}, {}, 14)
    assert len(asked) == 2 and [d["day"] for d in plan["itinerary"]] == list(range(1, 15))


def test_long_scratchpad_gives_every_day_its_own_lines():
    rows = [{"date": f"2035-04-{d:02d}", "time": "10:00", "place": f"Miejsce {d}", "description": "opis " * 150 + "\n- lista"} for d in range(1, 26)]
    text = travel_plan_service.plan_as_text([{"type": "days", "rows": rows}], limit=40_000)
    part = pv._scratch_for_day(text, "2035-04-20")
    assert "Miejsce 20:" in part and "Miejsce 19:" in part and "Miejsce 5:" not in part


def test_day_prompt_carries_the_instruction(monkeypatch):
    prompts = []
    monkeypatch.setattr(pv, "_ai", lambda system, prompt, uid, images=None, op="": (prompts.append(prompt) or ({"title": "D", "items": []}, "m")))
    old = {"date": "2035-04-02", "items": [{"title": "Muzeum", "time": "10:00", "kind": "sight"}]}
    pv.generate_day(UID, {}, {"travel": {}}, "2035-04-02", old, "", instruction="Bez muzeów")
    pv.generate_day(UID, {}, {"travel": {}}, "2035-04-02", old, "")
    assert "Bez muzeów" in prompts[0] and "Muzeum" in prompts[0] and "Polecenie użytkownika" not in prompts[1]
