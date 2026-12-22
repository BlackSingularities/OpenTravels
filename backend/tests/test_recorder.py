"""GPS recorder: segmentation, matching, imports, notes and applying a draft."""
import math
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app.services import recorder_segmentation as seg
from app.services import recorder_service as svc
from app.services.geocoding_service import geocoding_service

HOTEL = (38.7100, -9.1400)      # Lisbon, Baixa
MUSEUM = (38.6970, -9.2060)     # Belém (~6 km)
SINTRA = (38.7980, -9.3880)     # ~23 km


def _ts(y, m, d, hh, mm=0):
    # Lisbon is UTC+0 in winter → local == UTC, keeps the assertions readable.
    return datetime(y, m, d, hh, mm, tzinfo=timezone.utc).timestamp()


def _still(at, t0, t1, step=60, jitter=0.0002):
    out, t, k = [], t0, 0
    while t <= t1:
        out.append({"t": t, "lat": at[0] + jitter * math.sin(k), "lon": at[1] + jitter * math.cos(k), "acc": 15})
        t += step
        k += 1
    return out


def _move(a, b, t0, t1, step=5, spd=None):
    out, n = [], max(int((t1 - t0) / step), 2)
    for i in range(n + 1):
        f = i / n
        p = {"t": t0 + (t1 - t0) * f, "lat": a[0] + (b[0] - a[0]) * f, "lon": a[1] + (b[1] - a[1]) * f, "acc": 8}
        if spd is not None:
            p["spd"] = spd
        out.append(p)
    return out


def _day_track():
    pts = []
    pts += _still(HOTEL, _ts(2026, 1, 10, 18), _ts(2026, 1, 11, 9))                # night 1
    pts += _move(HOTEL, MUSEUM, _ts(2026, 1, 11, 9, 1), _ts(2026, 1, 11, 9, 20), spd=6.0)   # taxi-ish 20 km/h
    pts += _still(MUSEUM, _ts(2026, 1, 11, 9, 21), _ts(2026, 1, 11, 11))            # museum visit
    pts += _move(MUSEUM, SINTRA, _ts(2026, 1, 11, 11, 1), _ts(2026, 1, 11, 11, 30), spd=14.0)  # car ~50 km/h
    pts += _still(SINTRA, _ts(2026, 1, 11, 11, 31), _ts(2026, 1, 11, 14))           # Sintra visit
    pts += _move(SINTRA, HOTEL, _ts(2026, 1, 11, 14, 1), _ts(2026, 1, 11, 14, 40), spd=16.0)
    pts += _still(HOTEL, _ts(2026, 1, 11, 14, 41), _ts(2026, 1, 12, 10))            # night 2
    return pts


@pytest.fixture(autouse=True)
def _no_network(monkeypatch):
    names = {
        HOTEL: {"name": "Hotel Baixa", "city": "Lizbona", "country": "Portugalia", "address": "Rua Augusta 1, Lizbona"},
        MUSEUM: {"name": "Mosteiro dos Jerónimos", "city": "Lizbona", "country": "Portugalia", "address": "Belém"},
        SINTRA: {"name": "Palácio da Pena", "city": "Sintra", "country": "Portugalia", "address": "Sintra"},
    }

    def fake(lat, lon):
        best = min(names, key=lambda k: seg.haversine_m(k[0], k[1], lat, lon))
        return names[best] if seg.haversine_m(best[0], best[1], lat, lon) < 1500 else None

    monkeypatch.setattr(geocoding_service, "reverse_details", fake)


def test_segmentation_finds_stays_visits_and_moves():
    segments = seg.segment_track(_day_track())
    kinds = [s["kind"] for s in segments]
    assert kinds == ["stay", "move", "visit", "move", "visit", "move", "stay"]
    stays = [s for s in segments if s["kind"] == "stay"]
    assert stays[0]["stayGroup"] == stays[1]["stayGroup"]
    assert all(s["night"] for s in stays)
    moves = [s for s in segments if s["kind"] == "move"]
    assert moves[1]["mode"] == "car"
    assert moves[1]["distanceKm"] > 15
    assert "2026-01-11T09:15" <= segments[2]["startLocal"] <= "2026-01-11T09:25"


def test_walk_and_flight_classification():
    walk = _move(HOTEL, (38.7150, -9.1450), _ts(2026, 1, 11, 9), _ts(2026, 1, 11, 9, 12), spd=1.3)
    assert seg.classify_mode(walk)[0] == "walk"
    # GPS off in the plane: two fixes 1800 km and 3 h apart.
    flight = [{"t": _ts(2026, 1, 11, 9), "lat": 52.16, "lon": 20.96}, {"t": _ts(2026, 1, 11, 12), "lat": 38.77, "lon": -9.13}]
    assert seg.classify_mode(flight)[0] == "flight"


def test_spikes_and_inaccurate_fixes_are_dropped():
    pts = _still(HOTEL, _ts(2026, 1, 10, 10), _ts(2026, 1, 10, 11))
    pts.insert(10, {"t": pts[9]["t"] + 1, "lat": 40.0, "lon": -3.0, "acc": 10})   # Madrid for one second
    pts.insert(20, {"t": pts[19]["t"] + 1, "lat": 38.80, "lon": -9.10, "acc": 900})
    cleaned = seg.clean_points(pts)
    assert all(abs(p["lat"] - HOTEL[0]) < 0.01 for p in cleaned)


def _headers(token):
    return {"Authorization": f"Bearer {token}"}


def test_full_flow_matches_existing_and_applies(client: TestClient, admin_token: str):
    h = _headers(admin_token)
    travel_id = client.post("/api/editor/travels", headers=h, json={
        "name": "Lizbona zimą", "startDate": "2026-01-10", "endDate": "2026-01-12", "countries": ["Portugalia"],
    }).json()["id"]
    # An accommodation the user already entered (booking times, no coordinates).
    acc = client.post(f"/api/editor/travels/{travel_id}/accommodations", headers=h, json={
        "name": "Hotel Baixa", "city": "Lizbona", "checkIn": "2026-01-10T15:00", "checkOut": "2026-01-12T11:00",
    })
    assert acc.status_code == 200, acc.text

    r = client.post("/api/recorder/recordings", headers=h, json={"id": "rec-test-0001", "travelId": travel_id})
    assert r.status_code == 200, r.text
    # Idempotent create (the phone retries offline-made creates).
    assert client.post("/api/recorder/recordings", headers=h, json={"id": "rec-test-0001"}).json()["travelId"] == travel_id

    pts = _day_track()
    for i in range(0, len(pts), 1000):
        batch = [{**p, "t": int(p["t"] * 1000)} for p in pts[i:i + 1000]]  # phone sends ms
        assert client.post("/api/recorder/recordings/rec-test-0001/points", headers=h, json={"points": batch}).status_code == 200
    again = client.post("/api/recorder/recordings/rec-test-0001/points", headers=h,
                        json={"points": [{**pts[0], "t": int(pts[0]["t"] * 1000)}]}).json()
    assert again["inserted"] == 0

    note = client.post("/api/recorder/recordings/rec-test-0001/notes", headers=h, json={
        "t": _ts(2026, 1, 11, 10), "lat": MUSEUM[0], "lon": MUSEUM[1], "text": "Bilet do klasztoru 18 euro",
    })
    assert note.status_code == 200

    draft = client.post("/api/recorder/recordings/rec-test-0001/analyze", headers=h, json={}).json()
    items = draft["items"]
    stays = [i for i in items if i["kind"] == "stay"]
    assert stays[0]["match"]["entity"] == "accommodation"
    assert stays[0]["match"]["action"] == "update"
    assert stays[0]["match"]["changes"]["actualCheckIn"] == "2026-01-10T18:00"
    visits = [i for i in items if i["kind"] == "visit"]
    assert visits[0]["proposal"]["data"]["name"] == "Mosteiro dos Jerónimos"
    assert "18 euro" in visits[0]["proposal"]["data"]["notes"]
    car = next(i for i in items if i["kind"] == "move" and i["mode"] == "car" and i["distanceKm"] > 15)
    assert car["proposal"]["entity"] == "carTrip"
    assert car["proposal"]["data"]["to"] == "Palácio da Pena"

    # Reject the first move, rename the Sintra visit.
    first_move = next(i for i in items if i["kind"] == "move")
    sintra = visits[1]
    res = client.post("/api/recorder/recordings/rec-test-0001/apply", headers=h, json={
        "items": {first_move["key"]: {"accepted": False}, sintra["key"]: {"data": {"name": "Pałac Pena"}}},
    }).json()
    assert res["ok"], res
    kinds = [c["kind"] for c in res["created"]]
    assert "accommodation" in kinds and "activity" in kinds and "carTrip" in kinds

    travel = client.get(f"/api/travels/{travel_id}", headers=h).json()
    hotel = travel["accommodation"][0]
    assert hotel["actualCheckIn"] == "2026-01-10T18:00"
    assert len(travel["accommodation"]) == 1          # matched, not duplicated
    activities = client.get(f"/api/travels/{travel_id}/expense-items", headers=h).json()
    assert any(a["name"] == "Pałac Pena" for a in activities)
    cars = client.get("/api/transport/car-trips", headers=h).json()
    trip = next(c for c in cars if c.get("travelId") == travel_id)
    assert trip.get("gpxUrl")

    # Re-applying does nothing new; re-analysing links what was created.
    assert client.post("/api/recorder/recordings/rec-test-0001/apply", headers=h, json={}).json()["created"] == []
    redo = client.post("/api/recorder/recordings/rec-test-0001/analyze", headers=h, json={}).json()
    car2 = next(i for i in redo["items"] if i["kind"] == "move" and i["mode"] == "car" and i["distanceKm"] > 15)
    assert car2["match"]["entity"] == "carTrip"


def test_import_fr24_csv_replaces_window(client: TestClient, admin_token: str):
    h = _headers(admin_token)
    client.post("/api/recorder/recordings", headers=h, json={"id": "rec-flight-01"})
    t0 = _ts(2026, 2, 1, 8)
    # Phone: at WAW, then two noisy fixes during the flight, then at LIS.
    phone = _still((52.165, 20.967), t0 - 3600, t0) + [
        {"t": t0 + 3600, "lat": 50.0, "lon": 10.0, "acc": 50},
        {"t": t0 + 7200, "lat": 45.0, "lon": 0.0, "acc": 50},
    ] + _still((38.774, -9.134), t0 + 4 * 3600, t0 + 5 * 3600)
    client.post("/api/recorder/recordings/rec-flight-01/points", headers=h, json={"points": phone})

    rows = ["Timestamp,UTC,Callsign,Position,Altitude,Speed,Direction"]
    for k in range(0, 61):
        f = k / 60
        lat = 52.165 + (38.774 - 52.165) * f
        lon = 20.967 + (-9.134 - 20.967) * f
        t = int(t0 + 600 + f * (4 * 3600 - 1200))
        rows.append(f'{t},2026-02-01T00:00:00Z,LOT123,"{lat:.4f},{lon:.4f}",35000,450,250')
    r = client.post(
        "/api/recorder/recordings/rec-flight-01/import", headers=h,
        files={"file": ("lot.csv", "\n".join(rows).encode(), "text/csv")},
    )
    assert r.status_code == 200, r.text
    assert r.json()["source"] == "csv" and r.json()["replaced"] == 2

    draft = client.post("/api/recorder/recordings/rec-flight-01/analyze", headers=h, json={}).json()
    flight = next(i for i in draft["items"] if i["kind"] == "move")
    assert flight["mode"] == "flight"
    assert flight["proposal"]["entity"] == "flight"
    assert "csv" in flight["sources"]


def test_gpx_without_times_needs_window(client: TestClient, admin_token: str):
    h = _headers(admin_token)
    client.post("/api/recorder/recordings", headers=h, json={"id": "rec-gpx-0001"})
    gpx = ('<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>'
           '<trkpt lat="38.71" lon="-9.14"/><trkpt lat="38.72" lon="-9.15"/><trkpt lat="38.73" lon="-9.16"/>'
           '</trkseg></trk></gpx>').encode()
    r = client.post("/api/recorder/recordings/rec-gpx-0001/import", headers=h, files={"file": ("a.gpx", gpx, "application/gpx+xml")})
    assert r.status_code == 400
    r = client.post("/api/recorder/recordings/rec-gpx-0001/import", headers=h,
                    files={"file": ("a.gpx", gpx, "application/gpx+xml")},
                    data={"start": "2026-03-01T10:00:00Z", "end": "2026-03-01T10:30:00Z"})
    assert r.status_code == 200, r.text
    assert r.json()["points"] == 3


def test_recorder_slot_falls_back_to_main(monkeypatch):
    from app.services import ai_providers as ap
    monkeypatch.setattr(ap, "get_ai_settings", lambda mask_secret=False: {
        "ai_openrouter_api_key": "k", "ai_openrouter_model": "main/model", "ai_openrouter_temperature": "0.3",
    })
    r = ap.resolve("recorder")
    assert (r["id"], r["model"], r["temperature"]) == ("openrouter", "main/model", 0.3)
    monkeypatch.setattr(ap, "get_ai_settings", lambda mask_secret=False: {
        "ai_openrouter_api_key": "k", "ai_openrouter_model": "main/model",
        "ai_recorder_provider": "anthropic", "ai_anthropic_api_key": "sk-ant", "ai_recorder_model": "claude-x",
        "ai_recorder_temperature": "0.1",
    })
    r = ap.resolve("recorder")
    assert (r["id"], r["model"], r["temperature"], r["apiKey"]) == ("anthropic", "claude-x", 0.1, "sk-ant")
    assert ap.resolve()["model"] == "main/model"


def _gpx(start, count, step=3):
    from datetime import datetime, timezone
    pts = "".join(
        f'<trkpt lat="{50 + k * 0.0001:.6f}" lon="{20 + k * 0.0001:.6f}">'
        f"<time>{datetime.fromtimestamp(start + k * step, timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')}</time></trkpt>" for k in range(count))
    return f'<?xml version="1.0"?><gpx version="1.0" xmlns="http://www.topografix.com/GPX/1/0"><trk><trkseg>{pts}</trkseg></trk></gpx>'.encode()


def test_import_of_a_whole_day_has_no_batch_limit(client: TestClient, admin_token: str):
    h = _headers(admin_token)
    client.post("/api/recorder/recordings", headers=h, json={"id": "rec-long-01"})
    r = client.post("/api/recorder/recordings/rec-long-01/import", headers=h,
                    files={"file": ("dzien.gpx", _gpx(_ts(2026, 7, 19, 8), 15365), "application/gpx+xml")})
    assert r.status_code == 200, r.text
    assert r.json()["points"] == 15365
    from app.services import recorder_service
    assert len(recorder_service.load_points(1, "rec-long-01")) == 15365


def test_failed_import_keeps_the_fixes_it_was_to_replace(client: TestClient, admin_token: str, monkeypatch):
    from app.services import recorder_service
    h = _headers(admin_token)
    client.post("/api/recorder/recordings", headers=h, json={"id": "rec-keep-01"})
    t0 = _ts(2026, 7, 20, 8)
    client.post("/api/recorder/recordings/rec-keep-01/points", headers=h, json={"points": _still((50.0, 20.0), t0, t0 + 600)})
    before = len(recorder_service.load_points(1, "rec-keep-01"))

    def broken(*a, **k):
        raise ValueError("x")
    monkeypatch.setattr(recorder_service, "_insert_points", broken)
    r = client.post("/api/recorder/recordings/rec-keep-01/import", headers=h,
                    files={"file": ("a.gpx", _gpx(t0, 200), "application/gpx+xml")})
    assert r.status_code == 400
    assert before > 0 and len(recorder_service.load_points(1, "rec-keep-01")) == before


def test_recordings_waiting_for_review_share_the_inbox(client: TestClient, admin_token: str):
    h = _headers(admin_token)
    travel_id = client.post("/api/editor/travels", headers=h, json={
        "name": "Lizbona, skrzynka", "startDate": "2026-01-10", "endDate": "2026-01-12", "countries": ["Portugalia"],
    }).json()["id"]
    before = client.get("/api/pool/count", headers=h).json()
    client.post("/api/recorder/recordings", headers=h, json={"id": "rec-inbox-0001", "travelId": travel_id})
    pts = _day_track()
    for i in range(0, len(pts), 1000):
        client.post("/api/recorder/recordings/rec-inbox-0001/points", headers=h, json={"points": pts[i:i + 1000]})
    client.put("/api/recorder/recordings/rec-inbox-0001", headers=h, json={"status": "stopped"})

    # Stopped, not analysed yet: one thing to do for that trip.
    queue = client.get("/api/pool", headers=h).json()["recordings"]
    mine = next(r for r in queue if r["id"] == "rec-inbox-0001")
    assert mine["status"] == "stopped" and mine["travelId"] == travel_id
    assert client.get("/api/pool/count", headers=h).json()["pools"].get(travel_id) == 1

    # Analysed: its ticked proposals count towards the trip, like the chat's.
    client.post("/api/recorder/recordings/rec-inbox-0001/analyze", headers=h, json={})
    mine = next(r for r in client.get("/api/pool", headers=h).json()["recordings"] if r["id"] == "rec-inbox-0001")
    assert mine["status"] == "analyzed" and mine["waiting"] > 0
    count = client.get("/api/pool/count", headers=h).json()
    assert count["pools"][travel_id] == mine["waiting"]
    assert count["total"] == before["total"] + mine["waiting"]

    # Saved: it leaves the inbox.
    assert client.post("/api/recorder/recordings/rec-inbox-0001/apply", headers=h, json={}).json()["ok"]
    assert all(r["id"] != "rec-inbox-0001" for r in client.get("/api/pool", headers=h).json()["recordings"])
    assert travel_id not in client.get("/api/pool/count", headers=h).json()["pools"]


def _draft_leg(key, start, end, km, mode="car"):
    return {"key": key, "index": int(key[1:]), "kind": "move", "mode": mode, "modeConfidence": 0.6,
            "start": start, "end": end, "startLocal": f"2026-07-19T{start // 3600:02d}:{start % 3600 // 60:02d}",
            "endLocal": f"2026-07-19T{end // 3600:02d}:{end % 3600 // 60:02d}", "tz": "UTC", "tzEnd": "UTC",
            "fromCoord": [51.0, -114.0], "toCoord": [51.2, -115.5], "distanceKm": km,
            "durationMin": (end - start) // 60, "avgKmh": 80, "p85Kmh": 90, "maxKmh": 110, "pointCount": 100,
            "noteIds": [], "photoIds": [], "accepted": True}


def test_merge_legs_through_a_technical_stop(client: TestClient, admin_token: str):
    from app.database import db
    from app.services import recorder_service as rs
    h = {"Authorization": f"Bearer {admin_token}"}
    client.post("/api/recorder/recordings", headers=h, json={"id": "rec-merge-01"})
    uid = client.get("/api/auth/me", headers=h).json()["id"]
    stop = {"key": "s1", "index": 1, "kind": "stop", "start": 36000, "end": 37200, "startLocal": "2026-07-19T10:00",
            "endLocal": "2026-07-19T10:20", "center": [51.1, -114.8], "durationMin": 20, "pointCount": 20,
            "noteIds": ["n1"], "photoIds": [], "accepted": False}
    items = [_draft_leg("s0", 30000, 36000, 147.8), stop, _draft_leg("s2", 37200, 39000, 38.3)]
    with db() as conn:
        rec = rs._load(conn, uid, "rec-merge-01")
        rec["draft"] = {"items": items, "extras": [{"key": "x0", "afterKey": "s1", "entity": "purchase", "data": {}}], "geotags": []}
        rs._save(conn, uid, rec)

    r = client.post("/api/recorder/recordings/rec-merge-01/merge", headers=h, json={"from": "s0", "to": "s2"})
    assert r.status_code == 200, r.text
    draft = r.json()
    assert [it["key"] for it in draft["items"]] == ["s0"]
    leg = draft["items"][0]
    assert leg["distanceKm"] == 186.1 and leg["endLocal"] == "2026-07-19T10:50" and leg["stopsInside"] == 1
    assert leg["noteIds"] == ["n1"] and leg["proposal"]["entity"] == "carTrip"
    assert draft["extras"][0]["afterKey"] == "s0"

    r = client.post("/api/recorder/recordings/rec-merge-01/merge", headers=h, json={"split": "s0"})
    assert [it["key"] for it in r.json()["items"]] == ["s0", "s1", "s2"]

    items[1] = {**stop, "kind": "stay"}
    with db() as conn:
        rec = rs._load(conn, uid, "rec-merge-01")
        rec["draft"]["items"] = items
        rs._save(conn, uid, rec)
    assert client.post("/api/recorder/recordings/rec-merge-01/merge", headers=h, json={"from": "s0", "to": "s2"}).status_code == 400


def _gpx_file(points) -> bytes:
    body = "".join(f'<trkpt lat="{p["lat"]:.6f}" lon="{p["lon"]:.6f}"><time>{datetime.fromtimestamp(p["t"], timezone.utc):%Y-%m-%dT%H:%M:%SZ}</time></trkpt>'
                   for p in points)
    return f'<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>{body}</trkseg></trk></gpx>'.encode()


def _trip(client, h, name, start, end):
    return client.post("/api/editor/travels", headers=h, json={"name": name, "startDate": start, "endDate": end, "countries": ["Kanada"]}).json()["id"]


CALGARY, BANFF = (51.0493, -114.0591), (51.2250, -115.8207)


@pytest.fixture
def alberta(monkeypatch):
    for module in (seg, svc):
        monkeypatch.setattr(module, "timezone_for", lambda lat, lon: "America/Edmonton")


def test_track_file_joins_the_trip_with_its_dates(client: TestClient, admin_token: str, alberta):
    h = _headers(admin_token)
    long = _trip(client, h, "Ameryka Północna", "2033-07-13", "2033-08-04")
    after = _trip(client, h, "Po powrocie", "2033-08-05", "2033-08-09")
    bus = client.post(f"/api/editor/travels/{long}/other-transports", headers=h, json={
        "type": "bus", "from": "Calgary", "to": "Banff", "departureTime": "2033-07-19T08:00", "arrivalTime": "2033-07-19T09:50"}).json()["id"]
    before = len(client.get("/api/travels", headers=h).json())
    # 08:14–09:51 in Calgary is the afternoon in UTC
    track = _still(CALGARY, _ts(2033, 7, 19, 13, 40), _ts(2033, 7, 19, 14, 13)) + _move(CALGARY, BANFF, _ts(2033, 7, 19, 14, 14), _ts(2033, 7, 19, 15, 51), spd=25)
    rec = client.post("/api/recorder/recordings", headers=h, json={"name": "20330719-081401", "status": "stopped"}).json()["id"]
    res = client.post(f"/api/recorder/recordings/{rec}/import", headers=h, files={"file": ("20330719-081401.gpx", _gpx_file(track))}).json()
    assert res["travelId"] == long
    got = client.get(f"/api/recorder/recordings/{rec}", headers=h).json()
    assert got["travelId"] == long and got["travelAuto"] is True
    draft = client.post(f"/api/recorder/recordings/{rec}/analyze", headers=h, json={}).json()
    move = next(i for i in draft["items"] if i["kind"] == "move")
    assert move["match"]["id"] == bus and move["match"]["action"] == "attachTrack"

    # another trip chosen by hand: linked records follow, dates do not overrule the choice
    client.put(f"/api/recorder/recordings/{rec}", headers=h, json={"travelId": after})
    moved = client.get(f"/api/recorder/recordings/{rec}", headers=h).json()
    move = next(i for i in moved["draft"]["items"] if i["kind"] == "move")
    assert moved["travelId"] == after and not moved.get("travelAuto") and not move.get("match") and move["proposal"]
    # taken out of trips: saving finds the trip by dates instead of making one
    client.put(f"/api/recorder/recordings/{rec}", headers=h, json={"travelId": None})
    assert client.post(f"/api/recorder/recordings/{rec}/analyze", headers=h, json={}).status_code == 200
    assert client.get(f"/api/recorder/recordings/{rec}", headers=h).json()["travelId"] is None
    applied = client.post(f"/api/recorder/recordings/{rec}/apply", headers=h, json={"items": {}}).json()
    assert applied["travelId"] == long and applied["ok"], applied
    assert len(client.get("/api/travels", headers=h).json()) == before
    for tid in (long, after):
        client.delete(f"/api/editor/travels/{tid}", headers=h)


def test_dates_decide_by_the_local_day_and_the_better_cover(client: TestClient, admin_token: str, alberta):
    h = _headers(admin_token)
    outer, inner = _trip(client, h, "Długa", "2034-07-01", "2034-07-30"), _trip(client, h, "Krótka", "2034-07-10", "2034-07-12")
    uid = 1
    late = _still(CALGARY, _ts(2034, 7, 13, 1), _ts(2034, 7, 13, 5))  # evening of the 12th there
    assert svc.travel_for_points(uid, late) == inner
    assert svc.travel_for_points(uid, late + _still(CALGARY, _ts(2034, 7, 13, 12), _ts(2034, 7, 14, 1))) == outer
    assert svc.travel_for_points(uid, _still(CALGARY, _ts(2034, 9, 1, 12), _ts(2034, 9, 1, 13))) is None
    # asked for a new trip: made even though the dates fit another one
    rec = client.post("/api/recorder/recordings", headers=h, json={"name": "Osobno", "status": "stopped"}).json()["id"]
    track = _still(CALGARY, _ts(2034, 7, 11, 15), _ts(2034, 7, 11, 16)) + _move(CALGARY, BANFF, _ts(2034, 7, 11, 16, 1), _ts(2034, 7, 11, 17, 30), spd=25)
    client.post(f"/api/recorder/recordings/{rec}/points", headers=h, json={"points": track})
    client.post(f"/api/recorder/recordings/{rec}/analyze", headers=h, json={})
    made = client.post(f"/api/recorder/recordings/{rec}/apply", headers=h, json={"items": {}, "newTravel": True}).json()["travelId"]
    assert made not in (outer, inner)
    for tid in (outer, inner, made):
        client.delete(f"/api/editor/travels/{tid}", headers=h)
