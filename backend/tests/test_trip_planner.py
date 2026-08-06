import json

from fastapi.testclient import TestClient

from app.services import travel_style_service as style_service
from app.services import trip_planner_service as svc


SAMPLE_PLAN = {
    "meta": {
        "title": "Lizbona — 3 dni",
        "destination": {"country": "Portugalia", "cities": ["Lizbona"]},
        "startDate": "2026-09-12",
        "endDate": "2026-09-14",
        "days": 3,
        "currency": "EUR",
        "themes": ["architektura"],
    },
    "overview": {"pitch": "Trzy dni w Baixie."},
    "accommodationOptions": [
        {"area": "Baixa", "type": "apartament", "priceBand": "€€", "pros": ["centralnie"], "cons": ["gwarno"]},
        {"area": "Príncipe Real", "type": "hotel", "priceBand": "€€€"},
    ],
    "itinerary": [
        {
            "day": 1, "city": "Lizbona",
            "blocks": [
                {"name": "Praça do Comércio", "time": "15:00", "costEstimate": 0, "currency": "EUR"},
                {"name": "Miradouro de Santa Luzia", "time": "18:00"},
            ],
            "transportLegs": [{"from": "Lotnisko", "to": "Baixa", "mode": "metro", "durationMin": 25, "costEstimate": 2}],
        },
        {
            "day": 2, "city": "Lizbona",
            "blocks": [{"name": "Klasztor Hieronimitów", "costEstimate": 12, "currency": "EUR"}],
        },
    ],
}


def _seed_plan(user_id: int = 1) -> str:
    return svc.save_plan(user_id, json.loads(json.dumps(SAMPLE_PLAN)))


def test_style_profile_is_empty_but_valid_without_history(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    r = client.get("/api/planner/style", headers=headers)
    assert r.status_code == 200
    profile = r.json()
    assert "travelCount" in profile
    assert isinstance(profile.get("signals"), list)


def test_style_profile_reads_real_history(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    travel_id = client.post("/api/editor/travels", json={
        "name": "Profil test",
        "startDate": "2025-05-01",
        "endDate": "2025-05-05",
        "countries": ["Portugalia"],
        "participants": ["A", "B"],
        "accommodation": [{
            "id": "acc-profile", "name": "Apartament", "city": "Lizbona",
            "checkIn": "2025-05-01T15:00", "checkOut": "2025-05-05T11:00",
            "price": 1000, "currency": "PLN", "wifi": True,
        }],
    }, headers=headers).json()["id"]
    client.post(f"/api/editor/travels/{travel_id}/expenses", json={
        "kind": "activity", "name": "Muzeum", "date": "2025-05-02",
        "category": "atrakcje", "subcategory": "muzeum", "price": 50, "currency": "PLN",
    }, headers=headers)

    profile = client.get("/api/planner/style", headers=headers).json()

    # Aggregates span every travel this test user owns, so assert shape and
    # presence rather than exact numbers — other tests add their own records.
    assert profile["travelCount"] >= 1
    assert profile["pace"]["avgTripDays"] > 0
    assert profile["accommodation"]["avgNightsPerStay"] > 0
    assert any(entry["name"] == "muzeum" for entry in profile["interests"]["topSubcategories"])
    assert any("dni" in signal for signal in profile["signals"])


def test_style_signals_use_polish_number_formatting():
    profile = {
        "pace": {"avgTripDays": 12.4, "activitiesPerDay": 0.37},
        "budget": {"avgPerDayPln": 519.08, "categoryShare": [{"category": "transport", "share": 0.47}]},
        "accommodation": {"avgNightsPerStay": 4.8},
        "transport": {"kmShareByMode": [{"mode": "flight", "share": 0.95, "km": 54470}]},
        "interests": {"topSubcategories": [{"name": "muzeum", "count": 3, "share": 0.5}]},
        "seasonality": {"favouriteMonths": [3, 10]},
    }

    signals = " ".join(style_service._signals(profile))

    assert "0,37" in signals and "0.37" not in signals
    assert "4,8 nocy" in signals
    # Mode slugs and month numbers are internal — the user sees Polish words.
    assert "samolot" in signals and "flight" not in signals
    assert "marzec, październik" in signals


def test_plan_crud_round_trip(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    me = client.get("/api/auth/me", headers=headers).json()
    plan_id = _seed_plan(me["id"])

    r = client.get("/api/planner/plans", headers=headers)
    assert r.status_code == 200
    assert any(row["id"] == plan_id for row in r.json())

    r = client.get(f"/api/planner/plans/{plan_id}", headers=headers)
    assert r.status_code == 200
    assert r.json()["meta"]["title"] == "Lizbona — 3 dni"

    r = client.put(f"/api/planner/plans/{plan_id}", json={"checklist": [{"when": "teraz", "items": [{"text": "x", "done": True}]}]}, headers=headers)
    assert r.status_code == 200
    assert client.get(f"/api/planner/plans/{plan_id}", headers=headers).json()["checklist"][0]["items"][0]["done"] is True

    assert client.delete(f"/api/planner/plans/{plan_id}", headers=headers).status_code == 200
    assert client.get(f"/api/planner/plans/{plan_id}", headers=headers).status_code == 404


def test_convert_creates_only_the_selected_items(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    me = client.get("/api/auth/me", headers=headers).json()
    plan_id = _seed_plan(me["id"])

    r = client.post(
        f"/api/planner/plans/{plan_id}/convert",
        json={
            "travel": True,
            "accommodations": [0],
            "days": {"0": {"blocks": [1], "transportLegs": [0]}},
        },
        headers=headers,
    )
    assert r.status_code == 200
    result = r.json()
    travel_id = result["travelId"]

    kinds = [entry["kind"] for entry in result["created"]]
    assert kinds.count("travel") == 1
    assert kinds.count("accommodation") == 1
    assert kinds.count("activity") == 1
    assert kinds.count("transport") == 1

    # Only the ticked block became a record — the other two blocks did not.
    items = client.get(f"/api/travels/{travel_id}/expense-items", headers=headers).json()
    assert [item["name"] for item in items] == ["Miradouro de Santa Luzia"]
    assert items[0]["date"] == "2026-09-12"

    accommodations = client.get(f"/api/travels/{travel_id}/accommodations", headers=headers).json()
    assert len(accommodations) == 1
    assert "Baixa" in accommodations[0]["name"]

    transport = client.get(f"/api/travels/{travel_id}/transport", headers=headers).json()
    assert len(transport["other"]) == 1
    assert transport["other"][0]["type"] == "metro"

    # The plan remembers what it produced.
    assert client.get(f"/api/planner/plans/{plan_id}", headers=headers).json()["convertedTravelId"] == travel_id


def test_convert_can_append_to_an_existing_travel(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    me = client.get("/api/auth/me", headers=headers).json()
    plan_id = _seed_plan(me["id"])
    travel_id = client.post("/api/editor/travels", json={"name": "Istniejąca"}, headers=headers).json()["id"]

    r = client.post(
        f"/api/planner/plans/{plan_id}/convert",
        json={"travelId": travel_id, "days": {"1": {"blocks": [0]}}},
        headers=headers,
    )
    assert r.status_code == 200
    assert r.json()["travelId"] == travel_id
    assert [entry["kind"] for entry in r.json()["created"]] == ["activity"]
    assert client.get(f"/api/travels/{travel_id}", headers=headers).json()["name"] == "Istniejąca"


def test_regenerate_rejects_unknown_section(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    me = client.get("/api/auth/me", headers=headers).json()
    plan_id = _seed_plan(me["id"])
    r = client.post(f"/api/planner/plans/{plan_id}/regenerate", json={"section": "wymyslona"}, headers=headers)
    assert r.status_code == 400


def test_generate_requires_a_destination(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    r = client.post("/api/planner/generate", json={"days": 5}, headers=headers)
    assert r.status_code == 400


def test_transport_slug_maps_polish_modes():
    assert svc._transport_slug("pociąg regionalny") == "train"
    assert svc._transport_slug("Metro") == "metro"
    assert svc._transport_slug("tramwaj 28E") == "tram"
    assert svc._transport_slug("rower miejski") == "other"
    assert svc._transport_slug(None) == "other"


def test_resolve_days_prefers_explicit_range_and_caps_length():
    start, end, days = svc._resolve_days({"startDate": "2026-09-12", "endDate": "2026-09-14"})
    assert (start.isoformat(), end.isoformat(), days) == ("2026-09-12", "2026-09-14", 3)

    start, end, days = svc._resolve_days({"startDate": "2026-09-12", "days": 4})
    assert (end.isoformat(), days) == ("2026-09-15", 4)

    _, _, days = svc._resolve_days({"days": 400})
    assert days == svc.MAX_PLAN_DAYS
