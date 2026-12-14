"""A photo tied to the activity, purchase or leg it was taken at."""
from fastapi.testclient import TestClient

from app.services import editor_service as svc, photo_links


class FakeDS:
    def __init__(self, **kw):
        self.flights = kw.get("flights", [])
        self.other_transports = kw.get("other_transports", [])
        self.car_trips = kw.get("car_trips", [])
        self.expense_items = kw.get("expense_items", [])
        self.travels = kw.get("travels", [])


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

    assert client.put("/api/editor/photos/lib:abc/link", json={"kind": "country", "id": "x"}, headers=headers).status_code == 400
    assert client.put("/api/editor/photos/lib:abc/link", json={"kind": "stay", "id": "x"}, headers=headers).status_code == 404
    assert client.put("/api/editor/photos/lib:abc/link", json={"kind": "activity", "id": "nope"}, headers=headers).status_code == 404


def _bkk(**kw) -> dict:
    base = {"id": "m1", "kind": "activity", "travelId": "t1", "name": "Muzeum", "date": "2025-07-30",
            "timezone": "Asia/Bangkok", "coordinates": [13.75, 100.5]}
    return {**base, **kw}


def test_stretch_moves_the_end_to_the_photo_in_the_place_zone():
    from app.services.photo_location_hints import photo_moment
    # 07:30 Polish (CEST) = 05:30Z = 12:30 in Bangkok, the visit is 10:00–11:00 there
    moment, _, _ = photo_moment(nas("2025-07-30T07:30:00"))
    assert photo_links.stretch(_bkk(time="10:00", endTime="11:00"), moment) == {"endTime": "12:30"}
    # 03:00 Polish = 08:00 in Bangkok → the start moves back, the old start becomes the end
    early, _, _ = photo_moment(nas("2025-07-30T03:00:00"))
    assert photo_links.stretch(_bkk(time="10:00"), early) == {"time": "08:00", "endTime": "10:00"}
    assert photo_links.stretch(_bkk(time="10:00", endTime="11:00"), early) == {"time": "08:00"}
    # inside, another day, a purchase or no hour → nothing changes
    inside, _, _ = photo_moment(nas("2025-07-30T05:30:00"))
    assert photo_links.stretch(_bkk(time="10:00", endTime="11:00"), inside) is None
    other_day, _, _ = photo_moment(nas("2025-07-31T07:30:00"))
    assert photo_links.stretch(_bkk(time="10:00"), other_day) is None
    assert photo_links.stretch(_bkk(time="10:00", kind="purchase"), moment) is None
    assert photo_links.stretch(_bkk(), moment) is None


def test_candidates_carry_the_stretch_and_the_whole_trip_on_request(client: TestClient):
    near = _bkk(time="10:00", endTime="11:00")
    far = _bkk(id="m2", name="Świątynia", date="2025-08-03", time="09:00")
    out = photo_links.candidates(FakeDS(expense_items=[near, far]), nas("2025-07-30T07:30:00"))
    assert [c["id"] for c in out] == ["m1"]
    assert out[0]["stretch"] == {"endTime": "12:30"} and out[0]["near"]
    everything = photo_links.candidates(FakeDS(expense_items=[near, far]), nas("2025-07-30T07:30:00"), everything=True)
    assert [c["id"] for c in everything] == ["m1", "m2"]
    assert everything[1]["near"] is False and "stretch" not in everything[1]


def test_link_widens_the_activity_hours(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    uid = client.get("/api/auth/me", headers=headers).json()["id"]
    travel = svc.create_travel(uid, {"name": "Turyn", "startDate": "2023-08-18", "endDate": "2023-08-19"})
    act = svc.create_expense_item(uid, travel, {"kind": "activity", "name": "Museo Egizio", "date": "2023-08-18",
                                                "time": "11:00", "endTime": "13:00", "timezone": "Europe/Rome"})
    from app.database import db
    import json as _json
    with db() as c:
        c.execute("INSERT INTO photos (id, user_id, travel_id, data) VALUES (?, ?, ?, ?)",
                  ("ph-turyn", uid, travel, _json.dumps({"id": "ph-turyn", "travelId": travel, "date": "2023-08-18",
                                                          "time": "14:33:24", "camera": "samsung SM-G998B",
                                                          "timezone": "Europe/Rome"})))
    links = client.get("/api/photos/ph-turyn/links?all=1", headers=headers).json()
    museum = next(c for c in links["candidates"] if c["id"] == act)
    assert museum["stretch"] == {"endTime": "14:34"}
    r = client.put("/api/editor/photos/ph-turyn/link", json={"kind": "activity", "id": act}, headers=headers)
    assert r.json()["stretch"] == {"endTime": "14:34"}
    items = {i["id"]: i for i in client.get(f"/api/travels/{travel}/expense-items", headers=headers).json()}
    assert items[act]["time"] == "11:00" and items[act]["endTime"] == "14:34"


def test_photo_can_be_pinned_to_a_stay_and_moved_away(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    uid = client.get("/api/auth/me", headers=headers).json()["id"]
    travel = svc.create_travel(uid, {"name": "Noclegi", "startDate": "2023-08-16", "endDate": "2023-08-27"})
    acc = svc.add_accommodation(uid, travel, {"name": "Santa Rita", "city": "Turyn", "timezone": "Europe/Rome",
                                              "checkIn": "2023-08-16T15:00", "checkOut": "2023-08-27T10:00",
                                              "photos": ["/api/images/hotel.jpg"]})
    act = svc.create_expense_item(uid, travel, {"kind": "activity", "name": "Muzeum", "date": "2023-08-18"})
    from app.database import db
    import json as _json
    with db() as c:
        c.execute("INSERT INTO photos (id, user_id, travel_id, data) VALUES (?, ?, ?, ?)",
                  ("ph-night", uid, travel, _json.dumps({"id": "ph-night", "travelId": travel, "date": "2023-08-18",
                                                         "time": "23:48:13", "camera": "samsung SM-G998B",
                                                         "timezone": "Europe/Rome"})))
    links = client.get("/api/photos/ph-night/links", headers=headers).json()
    stay = next(c for c in links["candidates"] if c["kind"] == "stay")
    assert stay["id"] == acc and stay["inProgress"]

    r = client.put("/api/editor/photos/ph-night/link", json={"kind": "stay", "id": acc}, headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["linked"][0]["kind"] == "stay"
    t = client.get(f"/api/travels/{travel}", headers=headers).json()
    stored = next(a for a in t["accommodation"] if a["id"] == acc)
    assert stored["linkedPhotos"] == ["ph-night"]
    assert len(stored["photos"]) == 1  # the pictures of the place stay as they were
    rec = client.get("/api/photos/ph-night/links", headers=headers).json()["records"]
    assert rec[0]["kind"] == "stay" and rec[0]["title"] == "Santa Rita"

    # moving it to the activity takes it off the stay
    client.put("/api/editor/photos/ph-night/link", json={"kind": "activity", "id": act}, headers=headers)
    t = client.get(f"/api/travels/{travel}", headers=headers).json()
    assert next(a for a in t["accommodation"] if a["id"] == acc)["linkedPhotos"] == []

    got = client.post("/api/photos/by-ids", json={"ids": ["ph-night", "nope", "lib:missing"]}, headers=headers).json()
    assert [p["id"] for p in got] == ["ph-night"]


def _photo(uid, travel, pid, date, time, **extra):
    from app.database import db
    import json as _json
    data = {"id": pid, "travelId": travel, "date": date, "time": time, "camera": "samsung SM-G998B",
            "timezone": "Europe/Rome", **extra}
    with db() as c:
        c.execute("INSERT INTO photos (id, user_id, travel_id, data) VALUES (?, ?, ?, ?)",
                  (pid, uid, travel, _json.dumps(data)))


def test_place_comes_from_the_activity_and_the_flight_in_progress(client: TestClient, admin_token: str):
    h = {"Authorization": f"Bearer {admin_token}"}
    uid = client.get("/api/auth/me", headers=h).json()["id"]
    travel = svc.create_travel(uid, {"name": "Miejsca", "startDate": "2017-03-01", "endDate": "2017-03-03"})
    act = svc.create_expense_item(uid, travel, {"kind": "activity", "name": "Museo Egizio", "location": "Museo Egizio",
                                                "city": "Turyn", "date": "2017-03-01", "time": "10:00", "endTime": "12:00",
                                                "timezone": "Europe/Rome", "coordinates": [45.0684, 7.6844]})
    flight = svc.create_flight(uid, travel, {
        "from": {"airport": "TRN", "city": "Turyn", "coordinates": [45.2008, 7.6496], "timezone": "Europe/Rome"},
        "to": {"airport": "FCO", "city": "Rzym", "coordinates": [41.8003, 12.2389], "timezone": "Europe/Rome"},
        "departureTime": "2017-03-02T10:00", "arrivalTime": "2017-03-02T11:00"})
    _photo(uid, travel, "pl-museum", "2017-03-01", "10:40:00")
    _photo(uid, travel, "pl-plane", "2017-03-02", "10:30:00")
    _photo(uid, travel, "pl-gps", "2017-03-01", "11:10:00", coordinates=[45.07, 7.69], location="Plac")

    museum = next(c for c in client.get("/api/photos/pl-museum/links", headers=h).json()["candidates"] if c["id"] == act)
    assert museum["place"]["coordinates"] == [45.0684, 7.6844]
    assert "Museo Egizio" in museum["place"]["location"]
    air = next(c for c in client.get("/api/photos/pl-plane/links", headers=h).json()["candidates"] if c["id"] == flight)
    lat, lon = air["place"]["coordinates"]
    assert 41.8 < lat < 45.2 and 7.6 < lon < 12.3  # half way along the route
    assert air["place"]["location"].startswith("W drodze")

    # suggestions: every unlinked photo of the trip with its best record
    sug = client.get(f"/api/photos/link-suggestions?travel_id={travel}", headers=h).json()["items"]
    best = {r["photo"]["id"]: r["options"][0] for r in sug}
    assert best["pl-museum"]["id"] == act and best["pl-plane"]["id"] == flight

    # linking with place: the photo without GPS takes it, the one with GPS keeps its own
    r = client.put("/api/editor/photos/pl-museum/link", json={"kind": "activity", "id": act, "place": True}, headers=h).json()
    assert r["place"]["coordinates"] == [45.0684, 7.6844]
    r = client.put("/api/editor/photos/pl-gps/link", json={"kind": "activity", "id": act, "place": True}, headers=h).json()
    assert r["place"] is None
    photos = {p["id"]: p for p in client.get(f"/api/travels/{travel}/photos", headers=h).json()}
    assert photos["pl-museum"]["coordinates"] == [45.0684, 7.6844]
    assert photos["pl-gps"]["coordinates"] == [45.07, 7.69]
    left = client.get(f"/api/photos/link-suggestions?travel_id={travel}", headers=h).json()["items"]
    assert {r["photo"]["id"] for r in left} == {"pl-plane"}
