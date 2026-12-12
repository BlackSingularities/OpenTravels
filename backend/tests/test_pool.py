"""Pending changes: storing, choosing, conflicts, saving as one operation, undo."""
import json

import pytest

from app.config import settings
from app.services import ai_editor_service as editor
from app.services import editor_service, pool_service as pool

UID = 1


@pytest.fixture
def trip(client, admin_token):
    travel_id = editor_service.create_travel(UID, {"name": "Lizbona", "startDate": "2031-05-01", "endDate": "2031-05-08", "countries": ["Portugalia"]})
    flight_id = editor_service.create_flight(UID, travel_id, {
        "flightNumber": "LO1", "departureTime": "2031-05-01T10:00", "ticketUrls": ["/api/images/uploads/a.pdf"], "notes": "okno"})
    yield travel_id, flight_id
    editor_service.delete_travel(UID, travel_id)


def draft(travel_id, *changes, **extra):
    return {"travelId": travel_id, "summary": "Zmiany", "changes": [{"id": f"c{n}", **c} for n, c in enumerate(changes)], **extra}


def update(flight_id, before, **data):
    return {"section": "flight", "action": "update", "targetId": flight_id, "title": "Lot", "data": {**before, **data}, "before": before}


def flight(flight_id):
    return editor._get_table_record_raw(UID, "flights", flight_id)


def pool_of(travel_id):
    return next((p for p in pool.overview(UID)["pools"] if p["id"] == travel_id), None)


def chosen(view, *indexes):
    return {i["id"]: i["revision"] for n, i in enumerate(view["items"]) if not indexes or n in indexes}


def test_update_keeps_only_changed_fields_and_preserves_manual_edits(trip):
    travel_id, flight_id = trip
    pool.store(UID, draft(travel_id, update(flight_id, flight(flight_id), departureTime="2031-05-01T12:00")), kind="mail", title="Zmiana lotu")
    view = pool_of(travel_id)
    assert view["items"][0]["data"] == {"departureTime": "2031-05-01T12:00"}
    assert view["sources"][0]["title"] == "Zmiana lotu"
    editor_service.update_flight(UID, flight_id, {"notes": "przejście"})
    result = pool.apply(UID, travel_id, chosen(view))
    assert flight(flight_id)["departureTime"] == "2031-05-01T12:00"
    assert flight(flight_id)["notes"] == "przejście"
    assert pool_of(travel_id) is None

    # Undo leaves the later manual edit of another field alone.
    editor_service.update_flight(UID, flight_id, {"notes": "środek"})
    pool.undo(UID, result["batchId"])
    assert flight(flight_id)["departureTime"] == "2031-05-01T10:00"
    assert flight(flight_id)["notes"] == "środek"
    assert len(pool_of(travel_id)["items"]) == 1
    with pytest.raises(pool.PoolError):
        pool.undo(UID, result["batchId"])


def test_manual_change_in_the_meantime_is_shown_and_blocks_the_old_view(trip):
    travel_id, flight_id = trip
    pool.store(UID, draft(travel_id, update(flight_id, flight(flight_id), departureTime="2031-05-01T12:00")), kind="mail", title="x")
    old = pool_of(travel_id)
    assert old["items"][0]["stale"] == []
    editor_service.update_flight(UID, flight_id, {"departureTime": "2031-05-01T09:00"})
    with pytest.raises(pool.PoolConflict):
        pool.apply(UID, travel_id, chosen(old))
    now = pool_of(travel_id)
    assert now["items"][0]["stale"] == ["departureTime"]
    result = pool.apply(UID, travel_id, chosen(now))
    editor_service.update_flight(UID, flight_id, {"departureTime": "2031-05-01T13:00"})
    with pytest.raises(pool.PoolConflict):
        pool.undo(UID, result["batchId"])
    assert flight(flight_id)["departureTime"] == "2031-05-01T13:00"


def test_contradictions_wait_for_a_choice(trip):
    travel_id, flight_id = trip
    for hour in ("12", "15"):
        pool.store(UID, draft(travel_id, update(flight_id, flight(flight_id), departureTime=f"2031-05-01T{hour}:00")), kind="mail", title=hour)
    view = pool_of(travel_id)
    assert view["items"][0]["conflictsWith"] == [view["items"][1]["id"]]
    with pytest.raises(pool.PoolConflict):
        pool.apply(UID, travel_id, chosen(view))
    result = pool.apply(UID, travel_id, chosen(view, 1))
    assert flight(flight_id)["departureTime"] == "2031-05-01T15:00"
    assert pool_of(travel_id) is None
    pool.undo(UID, result["batchId"])
    assert len(pool_of(travel_id)["items"]) == 2


def test_new_trip_joined_by_next_message_then_undone(client, admin_token):
    first = pool.store(UID, draft(None,
                                  {"section": "travel", "action": "create", "title": "Rzym", "data": {"name": "Rzym", "startDate": "2032-01-01", "endDate": "2032-01-04", "countries": ["Włochy"]}},
                                  {"section": "flight", "action": "create", "title": "Lot", "data": {"flightNumber": "FR1"}}), kind="mail", title="1")
    assert pool.is_new(first["pool"])
    waiting = pool.context_for_ai(UID)["pendingChanges"][first["pool"]]
    second = pool.store(UID, draft(first["pool"],
                                   {"section": "travel", "action": "create", "title": "Rzym znowu", "data": {"name": "Rzym"}},
                                   {"section": "flight", "action": "create", "title": "Lot z ceną", "replaces": [waiting[1]["id"]], "data": {"price": 200}}), kind="mail", title="2")
    assert second["pool"] == first["pool"]
    view = pool_of(first["pool"])
    assert [i["title"] for i in view["items"]] == ["Rzym", "Lot z ceną"]
    assert view["items"][1]["data"] == {"flightNumber": "FR1", "price": 200}
    with pytest.raises(pool.PoolError):
        pool.apply(UID, first["pool"], chosen(view, 1))
    result = pool.apply(UID, first["pool"], chosen(view))
    assert editor._get_travel_raw(UID, result["travelId"])["name"] == "Rzym"
    assert len(editor_service_flights(result["travelId"])) == 1
    pool.undo(UID, result["batchId"])
    assert editor._get_travel_raw(UID, result["travelId"]) is None
    assert editor_service_flights(result["travelId"]) == []
    assert len(pool_of(first["pool"])["items"]) == 2
    pool.reject(UID, [i["id"] for i in pool_of(first["pool"])["items"]])
    assert pool_of(first["pool"]) is None


def editor_service_flights(travel_id):
    return [k for k in pool._snapshot(UID, travel_id) if k.startswith("flights:")]


def test_assign_to_existing_trip_drops_the_new_one(trip):
    travel_id, _ = trip
    stored = pool.store(UID, draft(None, {"section": "travel", "action": "create", "title": "T", "data": {"name": "T"}},
                                   {"section": "accommodation", "action": "create", "title": "Hotel", "data": {"name": "Hotel"}}), kind="mail", title="m")
    pool.assign(UID, stored["pool"], travel_id)
    view = pool_of(travel_id)
    assert [i["title"] for i in view["items"]] == ["Hotel"]
    result = pool.apply(UID, travel_id, chosen(view))
    assert [a["name"] for a in editor._get_travel_raw(UID, travel_id)["accommodation"]] == ["Hotel"]
    pool.undo(UID, result["batchId"])
    assert editor._get_travel_raw(UID, travel_id)["accommodation"] == []


def test_deleting_is_undone_with_everything(trip):
    travel_id, flight_id = trip
    was = flight(flight_id)
    pool.store(UID, draft(travel_id, {"section": "flight", "action": "delete", "targetId": flight_id, "title": "Odwołany", "data": {}}), kind="mail", title="m")
    result = pool.apply(UID, travel_id, chosen(pool_of(travel_id)))
    assert flight(flight_id) is None
    from app.services.media_service import _collect_referenced_paths
    assert "uploads/a.pdf" in _collect_referenced_paths()
    pool.undo(UID, result["batchId"])
    assert flight(flight_id) == was


def test_failed_operation_leaves_nothing_behind(trip, monkeypatch):
    travel_id, flight_id = trip
    pool.store(UID, draft(travel_id, update(flight_id, flight(flight_id), departureTime="2031-05-01T12:00"),
                          {"section": "carTrip", "action": "create", "title": "Auto", "data": {"from": "A", "to": "B"}}), kind="mail", title="m")
    before = pool._snapshot(UID, travel_id)
    monkeypatch.setattr(editor_service, "create_car_trip", lambda *a: (_ for _ in ()).throw(RuntimeError("dysk")))
    with pytest.raises(RuntimeError):
        pool.apply(UID, travel_id, chosen(pool_of(travel_id)))
    assert pool._snapshot(UID, travel_id) == before
    assert len(pool_of(travel_id)["items"]) == 2


def test_ticket_goes_to_the_booking_and_joins_existing_ones(trip, client, admin_token):
    travel_id, flight_id = trip
    folder = settings.data_path / "assets" / "ai_uploads" / "tmp" / str(UID) / "sesja1"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "x.pdf").write_bytes(b"%PDF-1.4 bilet")
    meta = {"id": "att1", "filename": "bilet żółty.pdf", "mimeType": "application/pdf", "size": 14, "purpose": "auto"}
    (folder / "manifest.json").write_text(json.dumps([{**meta, "localPath": str(folder / "x.pdf")}]), encoding="utf-8")
    change = {**update(flight_id, flight(flight_id)), "attachmentIds": ["att1"]}
    stored = pool.store(UID, draft(travel_id, change, sessionId="sesja1", attachments=[meta]), kind="mail", title="m")
    headers = {"Authorization": f"Bearer {admin_token}"}
    r = client.get(f"/api/pool/sources/{stored['sourceId']}/files/att1", headers=headers)
    assert r.content == b"%PDF-1.4 bilet" and "attachment" in r.headers["content-disposition"]
    view = pool_of(travel_id)
    r = client.post(f"/api/pool/{travel_id}/apply", headers=headers, json={"items": chosen(view)})
    assert r.status_code == 200, r.text
    tickets = flight(flight_id)["ticketUrls"]
    assert len(tickets) == 2 and tickets[0] == "/api/images/uploads/a.pdf"
    # Undo returns the proposal, so its file has to be there still.
    assert client.post(f"/api/pool/history/{r.json()['batchId']}/undo", headers=headers).status_code == 200
    assert flight(flight_id)["ticketUrls"] == ["/api/images/uploads/a.pdf"]
    assert (folder / "x.pdf").exists()


def test_edit_and_counts_over_http(trip, client, admin_token):
    travel_id, flight_id = trip
    headers = {"Authorization": f"Bearer {admin_token}"}
    body = {"draft": draft(travel_id, update(flight_id, flight(flight_id), departureTime="2031-05-01T12:00")), "changeIds": ["c0"]}
    assert client.post("/api/pool/draft", headers=headers, json=body).json()["items"] == 1
    assert client.get("/api/pool/count", headers=headers).json()["pools"][travel_id] == 1
    item = pool_of(travel_id)["items"][0]
    r = client.patch(f"/api/pool/items/{item['id']}", headers=headers, json={"data": {**item["before"], "departureTime": "2031-05-01T11:00", "notes": "nowe"}})
    assert r.json()["data"] == {"departureTime": "2031-05-01T11:00", "notes": "nowe"}
    stale = client.post(f"/api/pool/{travel_id}/apply", headers=headers, json={"items": {item["id"]: item["revision"]}})
    assert stale.status_code == 409
    assert client.get("/api/pool").status_code == 401
