"""Location hints for photos without GPS (photo editor)."""
from datetime import datetime, timezone

from fastapi.testclient import TestClient

from app.services.photo_location_hints import location_hints, photo_moment, to_utc


class FakeDS:
    def __init__(self, **kw):
        self.flights = kw.get("flights", [])
        self.other_transports = kw.get("other_transports", [])
        self.car_trips = kw.get("car_trips", [])
        self.travels = kw.get("travels", [])
        self.expense_items = kw.get("expense_items", [])
        self.photos = kw.get("photos", [])


def nas(date: str, source: str = "exif") -> dict:
    return {"id": "lib:x", "source": "library", "date": date, "dateSource": source, "filename": "DSC1.JPG"}


def test_nas_camera_time_is_polish_time():
    at, day_only, tz = photo_moment(nas("2025-07-29T19:04:00"))
    assert tz == "Europe/Warsaw" and not day_only
    # summer: CEST = UTC+2
    assert at == datetime(2025, 7, 29, 17, 4, tzinfo=timezone.utc)


def test_folder_dated_nas_file_knows_only_its_day():
    _, day_only, _ = photo_moment(nas("2025-07-29T12:00:00", source="folder"))
    assert day_only


def test_flight_in_progress_gives_an_interpolated_position(client: TestClient):
    # WAW 12:00 Warsaw (10:00Z) → DXB 20:00 Dubai (16:00Z); photo at 15:00 Warsaw = 13:00Z → halfway
    flight = {
        "id": "f1", "travelId": "t1", "flightNumber": "LO1",
        "from": {"airport": "WAW", "coordinates": [52.17, 20.97], "timezone": "Europe/Warsaw"},
        "to": {"airport": "DXB", "coordinates": [25.25, 55.36], "timezone": "Asia/Dubai"},
        "departureTime": "2025-07-24T12:00:00", "arrivalTime": "2025-07-24T20:00:00",
    }
    out = location_hints(999999, FakeDS(flights=[flight]), [nas("2025-07-24T15:00:00")])
    top = out["hints"][0]
    assert top["kind"] == "flight"
    assert "50%" in top["detail"]
    lat, lng = top["coordinates"]
    assert 35 < lat < 45 and 35 < lng < 45
    assert out["moment"]["camera"] == "2025-07-24T15:00"


def test_activity_is_matched_in_local_time_of_its_place(client: TestClient):
    # 19:00 Polish time in July = 17:00Z = 00:00 in Bangkok next day
    act = {"id": "a1", "kind": "activity", "travelId": "t1", "name": "Kolacja",
           "coordinates": [13.75, 100.5], "timezone": "Asia/Bangkok", "date": "2025-07-30", "time": "00:10"}
    far = {"id": "a2", "kind": "activity", "travelId": "t1", "name": "Rano",
           "coordinates": [13.70, 100.4], "timezone": "Asia/Bangkok", "date": "2025-07-29", "time": "09:00"}
    out = location_hints(999999, FakeDS(expense_items=[act, far]), [nas("2025-07-29T19:00:00")])
    names = [h["title"] for h in out["hints"]]
    assert names[0] == "Kolacja"
    assert out["hints"][0]["deltaMinutes"] == 10
    assert out["moment"]["localZone"] == "Asia/Bangkok"
    assert out["moment"]["local"] == "2025-07-30T00:00"


def test_stay_covers_the_night(client: TestClient):
    travel = {"id": "t1", "accommodation": [{
        "name": "Hotel", "city": "Rzym", "coordinates": [41.9, 12.5], "timezone": "Europe/Rome",
        "checkIn": "2024-05-01T15:00:00", "checkOut": "2024-05-04T11:00:00"}]}
    out = location_hints(999999, FakeDS(travels=[travel]), [nas("2024-05-02T23:30:00")])
    assert out["hints"][0]["kind"] == "stay"
    assert "noc" in out["hints"][0]["detail"]


def test_no_date_no_hints():
    out = location_hints(999999, FakeDS(), [{"id": "p", "date": ""}])
    assert out["hints"] == [] and out["moment"] is None


def test_endpoint_requires_ids(client: TestClient, admin_token: str):
    r = client.post("/api/photos/location-hints", json={"ids": []}, headers={"Authorization": f"Bearer {admin_token}"})
    assert r.status_code == 400
    r = client.post("/api/photos/location-hints", json={"ids": ["lib:nope"]}, headers={"Authorization": f"Bearer {admin_token}"})
    assert r.status_code == 200 and r.json()["hints"] == []


def test_to_utc_defaults_to_polish_time():
    assert to_utc(datetime(2025, 1, 10, 12, 0), None) == datetime(2025, 1, 10, 11, 0, tzinfo=timezone.utc)


def test_nearby_gps_photos_use_the_computed_moment(client: TestClient):
    from app.services.photo_location_hints import nearby_gps_photos

    # target: camera frame 15:00 Polish time (13:00Z)
    camera = {"id": "u1", "date": "2025-07-24", "time": "15:20", "camera": "SONY ILCE-7M3",
              "coordinates": [25.2, 55.3], "filename": "a.jpg"}            # camera clock = Polish → +20 min
    phone = {"id": "u2", "date": "2025-07-24", "time": "17:10", "camera": "Apple iPhone 15",
             "timezone": "Asia/Dubai", "coordinates": [25.1, 55.2], "filename": "b.jpg"}  # 13:10Z → +10 min
    late = {"id": "u3", "date": "2025-07-24", "time": "15:45", "camera": "SONY ILCE-7M3",
            "coordinates": [25.0, 55.0], "filename": "c.jpg"}             # +45 min → outside
    no_gps = {"id": "u4", "date": "2025-07-24", "time": "15:05", "camera": "SONY ILCE-7M3"}
    out = nearby_gps_photos(999999, FakeDS(photos=[camera, phone, late, no_gps]), nas("2025-07-24T15:00:00"))
    assert [p["id"] for p in out["photos"]] == ["u2", "u1"]
    assert [p["deltaMinutes"] for p in out["photos"]] == [10, 20]
    assert out["photos"][0]["at"] == "2025-07-24T17:10"  # local time at the place
    assert out["moment"] == "2025-07-24T13:00:00Z"


def test_nearby_gps_photos_need_a_time():
    from app.services.photo_location_hints import nearby_gps_photos

    out = nearby_gps_photos(999999, FakeDS(), nas("2025-07-24T12:00:00", source="folder"))
    assert out["photos"] == [] and out["dayOnly"]


def test_nearby_gps_endpoint(client: TestClient, admin_token: str):
    r = client.get("/api/photos/lib:nope/nearby-gps", headers={"Authorization": f"Bearer {admin_token}"})
    assert r.status_code == 404
