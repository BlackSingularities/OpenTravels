"""A photo tied to the activity, purchase or leg it was taken at."""
from fastapi.testclient import TestClient

from app.services import editor_service as svc, photo_links


class FakeDS:
    def __init__(self, **kw):
        self.flights = kw.get("flights", [])
        self.other_transports = kw.get("other_transports", [])
        self.car_trips = kw.get("car_trips", [])
        self.expense_items = kw.get("expense_items", [])


def nas(date: str, travel_id: str = "t1") -> dict:
    return {"id": "lib:x", "source": "library", "date": date, "dateSource": "exif", "travelId": travel_id}


def test_leg_in_progress_comes_first(client: TestClient):
    flight = {
        "id": "f1", "travelId": "t1", "flightNumber": "LO1",
        "from": {"airport": "WAW", "coordinates": [52.17, 20.97], "timezone": "Europe/Warsaw"},
        "to": {"airport": "DXB", "coordinates": [25.25, 55.36], "timezone": "Asia/Dubai"},
        "departureTime": "2025-07-24T12:00:00", "arrivalTime": "2025-07-24T20:00:00",
    }
    lunch = {"id": "a1", "kind": "activity", "travelId": "t1", "name": "Obiad", "date": "2025-07-24", "time": "11:00",
             "coordinates": [52.23, 21.01]}
    other_trip = {"id": "a9", "kind": "activity", "travelId": "t2", "name": "Inna podróż", "date": "2025-07-24", "time": "15:00"}
    out = photo_links.candidates(FakeDS(flights=[flight], expense_items=[lunch, other_trip]), nas("2025-07-24T15:00:00"))
    assert [c["id"] for c in out] == ["f1", "a1"]
    assert out[0]["inProgress"] and out[0]["kind"] == "flight"
    assert out[1]["deltaMinutes"] == -240


def test_day_only_activity_is_offered_for_that_day(client: TestClient):
    museum = {"id": "a2", "kind": "activity", "travelId": "t1", "name": "Muzeum", "date": "2025-07-24"}
    out = photo_links.candidates(FakeDS(expense_items=[museum]), nas("2025-07-24T18:30:00"))
    assert out and out[0]["id"] == "a2" and out[0]["deltaMinutes"] is None
    assert photo_links.candidates(FakeDS(expense_items=[museum]), nas("2025-07-26T18:30:00")) == []


def test_link_moves_the_photo_between_records(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    me = client.get("/api/auth/me", headers=headers).json()
    uid = me["id"]
    travel = svc.create_travel(uid, {"name": "Linki", "startDate": "2025-07-24", "endDate": "2025-07-25"})
    act = svc.create_expense_item(uid, travel, {"kind": "activity", "name": "Muzeum", "date": "2025-07-24", "photos": ["p-old"]})
    ride = svc.create_other_transport(uid, travel, {"type": "pociąg", "from": "A", "to": "B",
                                                     "departureTime": "2025-07-24T10:00", "arrivalTime": "2025-07-24T12:00"})

    r = client.put("/api/editor/photos/lib:abc/link", json={"kind": "activity", "id": act}, headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["linked"] == [{"kind": "activity", "id": act}]

    r = client.put("/api/editor/photos/lib:abc/link", json={"kind": "transport", "id": ride}, headers=headers)
    assert r.json()["linked"] == [{"kind": "transport", "id": ride}]
    items = {i["id"]: i for i in client.get(f"/api/travels/{travel}/expense-items", headers=headers).json()}
    assert items[act]["photos"] == ["p-old"]

    r = client.put("/api/editor/photos/lib:abc/link", json={"kind": None}, headers=headers)
    assert r.json()["linked"] == []

    assert client.put("/api/editor/photos/lib:abc/link", json={"kind": "stay", "id": "x"}, headers=headers).status_code == 400
    assert client.put("/api/editor/photos/lib:abc/link", json={"kind": "activity", "id": "nope"}, headers=headers).status_code == 404
