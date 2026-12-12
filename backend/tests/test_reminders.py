"""Reminders: derived from bookings, decided by the person, sent once."""
import json
from datetime import datetime, timedelta, timezone

import pytest

from app.database import db
from app.services import document_service as documents, notify_service, reminder_service as rem

UID = 1
NOW = datetime(2027, 5, 20, 12, 0, tzinfo=timezone.utc)
WAW = {"city": "Warszawa", "airport": "WAW", "timezone": "Europe/Warsaw"}
ORD = {"city": "Chicago", "airport": "ORD", "timezone": "America/Chicago"}


def put(table, rid, data, travel="rt"):
    with db() as conn:
        if table == "travels":
            conn.execute("INSERT OR REPLACE INTO travels (id, user_id, data) VALUES (?,?,?)", (rid, UID, json.dumps(data)))
        else:
            conn.execute(f"INSERT OR REPLACE INTO {table} (id, user_id, travel_id, data) VALUES (?,?,?,?)", (rid, UID, travel, json.dumps(data)))


TRIP = {"name": "Chicago", "startDate": "2027-06-10", "endDate": "2027-06-14", "accommodation": [
    {"id": "a1", "name": "Hotel", "checkIn": "2027-06-11T15:00", "checkOut": "2027-06-13T10:00", "timezone": "America/Chicago",
     "price": 100, "currency": "USD", "paymentDue": "2027-06-01", "amountDue": 80, "freeCancelUntil": "2027-06-05T18:00"}]}
FLIGHT = {"from": WAW, "to": ORD, "flightNumber": "LO1", "departureTime": "2027-06-10T17:00", "arrivalTime": "2027-06-10T20:20", "bookingRef": "ABC123"}


@pytest.fixture
def trip(admin_token):
    put("travels", "rt", TRIP)
    put("flights", "rf", FLIGHT)
    yield
    with db() as conn:
        for table in ("travels", "flights", "other_transports"):
            conn.execute(f"DELETE FROM {table} WHERE id LIKE 'r%'")
        conn.execute("DELETE FROM reminder_states"); conn.execute("DELETE FROM reminder_prefs"); conn.execute("DELETE FROM documents")
    rem._failed.clear()


def get(now=NOW):
    return {r.id: r for r in rem.compute(UID, now)}


def test_times_are_local_and_the_airline_rule_applies(trip):
    r = get()
    assert rem._iso(r["departure:rf"].at) == "2027-06-10T15:00:00Z"
    assert rem._iso(r["checkin:rf"].at) == "2027-06-09T03:00:00Z"  # LO: 36 h
    assert "ABC123" in r["checkin:rf"].text
    assert rem._iso(r["stay:rt.a1"].at) == "2027-06-11T20:00:00Z"  # 15:00 in Chicago
    assert rem._iso(r["cancellation:rt.a1"].at) == "2027-06-05T23:00:00Z"
    assert "80 USD" in r["payment:rt.a1"].text
    # A time from the confirmation wins over the rule; before the rule, the person's own.
    put("flights", "rf", {**FLIGHT, "checkInOpens": "2027-06-08T17:00"})
    assert rem._iso(get()["checkin:rf"].at) == "2027-06-08T15:00:00Z"
    put("flights", "rf", FLIGHT)
    rem.save_prefs(UID, {"checkin": {"lo": 48}}, True)
    assert rem._iso(get()["checkin:rf"].at) == "2027-06-08T15:00:00Z"


def test_nights_on_the_way_need_no_bed(trip):
    assert get()["lodging:rt"].sig == ["2027-06-10", "2027-06-13"]
    put("other_transports", "ro", {"type": "train", "from": "A", "to": "B", "departureTime": "2027-06-13T22:00", "arrivalTime": "2027-06-14T07:00"})
    assert get()["lodging:rt"].sig == ["2027-06-10"]


def test_past_trips_and_finished_plan_items_are_quiet(trip):
    assert not get(datetime(2027, 7, 20, tzinfo=timezone.utc))
    items = [{"id": "b1", "title": "Bilet do muzeum", "due": "2027-06-01", "status": "todo"}, {"id": "b2", "title": "Prom", "due": "2027-06-01", "status": "done"}]
    put("travels", "rt", {**TRIP, "planView": {"modules": {"bookings": {"items": items}}}})
    assert [k for k in get() if k.startswith("ticket")] == ["ticket:rt.b1"]


def test_dismissed_stays_dismissed_until_something_new(trip):
    rem._store(UID, "lodging:rt", ["2027-06-10", "2027-06-13"], "dismissed", None, {})
    assert get()["lodging:rt"].status == "dismissed"
    put("travels", "rt", {**TRIP, "accommodation": []})
    assert get()["lodging:rt"].status == "open"


@pytest.fixture
def sent(trip, monkeypatch):
    log = []
    monkeypatch.setattr(notify_service, "send", lambda channel, messages: log.append((channel, messages)))
    rem.save_prefs(UID, {"quiet": {"on": False}, "push": [{"type": "ntfy", "url": "http://127.0.0.1/t", "token": "tajne"}]}, True)
    return log


def test_everything_is_sent_once_and_again_after_a_change(sent):
    at = datetime(2027, 6, 9, 16, 0, tzinfo=timezone.utc)
    assert rem.dispatch(UID, at) >= 2
    assert sent[0][0]["token"] == "tajne"
    assert rem.dispatch(UID, at + timedelta(minutes=1)) == 0
    put("flights", "rf", {**FLIGHT, "departureTime": "2027-06-10T18:30"})
    assert rem.dispatch(UID, at + timedelta(minutes=2)) == 1  # leaves within a day only from 16:30
    assert "Zmiana terminu" in sent[-1][1][0]["text"] and sent[-1][1][0]["id"] == "checkin:rf"


def test_failed_channel_is_retried_later_and_not_marked_as_sent(sent, monkeypatch):
    at = datetime(2027, 6, 9, 16, 0, tzinfo=timezone.utc)
    monkeypatch.setattr(notify_service, "send", lambda c, m: "Nie działa")
    assert rem.dispatch(UID, at) == 0
    assert rem.view_prefs(UID)["push"][0]["error"] == "Nie działa"
    monkeypatch.setattr(notify_service, "send", lambda c, m: None)
    assert rem.dispatch(UID, at) == 0  # waits
    rem._failed.clear()
    assert rem.dispatch(UID, at) >= 2


def test_quiet_hours_wait_unless_it_would_be_too_late(trip):
    rem.save_prefs(UID, {"quiet": {"on": True, "from": "22:00", "to": "07:00"}}, True)
    prefs = rem.load_prefs(UID)
    r = get()["checkin:rf"]
    assert rem._iso(r.fire) == "2027-06-09T03:00:00Z"  # 5:00 in Warsaw
    assert rem._iso(rem.notify_at(r, prefs)) == "2027-06-09T05:00:00Z"
    r.until = r.fire + timedelta(minutes=30)
    assert rem.notify_at(r, prefs) == r.fire


def test_tokens_stay_with_their_address(trip):
    body = {"push": [{"type": "gotify", "url": "http://127.0.0.1", "token": "x"}]}
    rem.save_prefs(UID, body, True)
    view = rem.view_prefs(UID)["push"][0]
    assert view["hasToken"] and "token" not in view
    rem.save_prefs(UID, {"push": [{"id": view["id"], "type": "gotify", "url": "http://127.0.0.1"}]}, True)
    assert rem.view_prefs(UID)["push"][0]["hasToken"]
    rem.save_prefs(UID, {"push": [{"id": view["id"], "type": "gotify", "url": "http://10.0.0.1"}]}, True)
    assert not rem.view_prefs(UID)["push"][0]["hasToken"]
    with pytest.raises(notify_service.ChannelError):
        rem.save_prefs(UID, body, False)  # a stranger must not reach the home network


def test_documents_are_encrypted_private_and_watch_trips(client, admin_token, trip):
    h = {"Authorization": f"Bearer {admin_token}"}
    doc = client.post("/api/documents", headers=h, json={"name": "Paszport", "kind": "passport", "number": "EA1234567", "expires": "2027-06-12"}).json()["id"]
    up = client.post(f"/api/documents/{doc}/files", headers=h, files={"file": ("skan.pdf", b"%PDF-1.4 tajne", "application/pdf")})
    assert up.status_code == 200, up.text
    item = client.get("/api/documents", headers=h).json()[0]
    assert item["number"] == "EA1234567" and item["files"][0]["name"] == "skan.pdf"
    url = f"/api/documents/{doc}/files/{item['files'][0]['id']}"
    assert client.get(url, headers=h).content == b"%PDF-1.4 tajne"
    assert client.get(url).status_code == 401
    with db() as conn:
        row = conn.execute("SELECT data, files FROM documents").fetchone()
    assert "EA123" not in row["data"] and "skan" not in row["files"]
    stored = documents._folder() / item["files"][0]["id"]
    assert b"tajne" not in stored.read_bytes()
    # It expires during the trip, so it is said at once.
    r = get()[f"document:{doc}"]
    assert r.fire <= NOW and "Chicago" in r.text
    assert client.delete(f"/api/documents/{doc}", headers=h).status_code == 200
    assert not stored.exists()


def test_api(client, admin_token, trip):
    h = {"Authorization": f"Bearer {admin_token}"}
    put("flights", "rf", {**FLIGHT, "departureTime": (datetime.now() + timedelta(hours=20)).strftime("%Y-%m-%dT%H:%M")})
    put("travels", "rt", {**TRIP, "startDate": "2020-01-01", "endDate": "2099-01-01", "accommodation": []})
    items = {i["id"]: i for i in client.get("/api/reminders", headers=h).json()["items"]}
    assert items["departure:rf"]["due"]
    later = (datetime.now(timezone.utc) + timedelta(hours=3)).isoformat()
    r = client.put("/api/reminders/items/departure:rf", headers=h, json={"status": "snoozed", "until": later})
    assert {i["id"]: i for i in r.json()["items"]}["departure:rf"]["status"] == "snoozed"
    assert client.put("/api/reminders/items/nope", headers=h, json={"status": "done"}).status_code == 400
    s = client.get("/api/reminders/settings", headers=h).json()
    assert client.put("/api/reminders/settings", headers=h, json={k: s[k] for k in ("kinds", "quiet", "checkin")}).status_code == 200
    client.put("/api/settings/modules", headers=h, json={"reminders": False})
    assert client.get("/api/reminders", headers=h).status_code == 404
    client.put("/api/settings/modules", headers=h, json={"reminders": True})
