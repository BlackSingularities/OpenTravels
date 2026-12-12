"""Immich: photos of the trips only, shown through the server, never copied."""
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest

from app import instance
from app.services import library_service as lib


def _asset(id, at, coords=None, **extra):
    return {
        "id": id, "type": "IMAGE", "originalFileName": f"{id}.jpg", "fileCreatedAt": at, "localDateTime": at,
        "updatedAt": "2026-01-01T00:00:00.000Z", "isTrashed": False,
        "exifInfo": {"make": "Sony", "model": "A7", "fileSizeInByte": 1000,
                     **({"latitude": coords[0], "longitude": coords[1]} if coords else {})}, **extra,
    }


@pytest.fixture
def immich():
    state = {"assets": [], "calls": []}

    class Handler(BaseHTTPRequestHandler):
        def _answer(self, status, body, kind="application/json", **headers):
            self.send_response(status)
            for k, v in {"Content-Type": kind, "Content-Length": str(len(body)), **headers}.items():
                self.send_header(k.replace("_", "-"), v)
            self.end_headers()
            self.wfile.write(body)

        def _ok(self):
            state["calls"].append(self.path)
            if self.headers.get("x-api-key") == "dobry":
                return True
            self._answer(401, b"{}")

        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            if self._ok():
                low, high = body.get("takenAfter", ""), body.get("takenBefore", "9")
                hits = [a for a in state["assets"] if low <= a["fileCreatedAt"] < high]
                page, size = body.get("page", 1), 2  # a small page, so paging is exercised
                part = hits[(page - 1) * size:page * size]
                more = str(page + 1) if len(hits) > page * size else None
                self._answer(200, json.dumps({"assets": {"items": part, "nextPage": more}}).encode())

        def do_GET(self):
            if self._ok():
                if self.headers.get("Range"):
                    self._answer(206, b"bc", "video/mp4", Content_Range="bytes 1-2/4")
                else:
                    self._answer(200, b"\xff\xd8obraz", "image/jpeg")

        def log_message(self, *args):
            pass

    server = HTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    state["url"] = f"http://127.0.0.1:{server.server_port}"
    yield state
    server.shutdown()


@pytest.fixture
def h(client, admin_token):
    headers = {"Authorization": f"Bearer {admin_token}"}
    uid = client.get("/api/auth/me", headers=headers).json()["id"]
    trip = client.post("/api/editor/travels", headers=headers, json={
        "name": "Immich", "startDate": "2019-03-10", "endDate": "2019-03-12", "countries": ["Włochy"],
        "cities": [{"name": "Neapol", "coordinates": [40.85, 14.27]}],
    }).json()["id"]
    yield {"headers": headers, "uid": uid, "trip": trip}
    client.delete(f"/api/editor/travels/{trip}", headers=headers)
    for folder in lib.list_folders(uid):
        lib.remove_folder(uid, folder["id"])


def _settle(uid):
    for _ in range(200):
        state = lib.scan_state(uid)
        if not state.get("running"):
            return state
        time.sleep(0.05)
    raise AssertionError("skanowanie trwa")


def _connect(client, h, immich, key="dobry"):
    r = client.post("/api/library/immich", headers=h["headers"], json={"url": immich["url"] + "/api/", "key": key, "label": "Dom"})
    if r.status_code == 200:
        _settle(h["uid"])
    return r


def test_only_photos_from_the_trip_are_taken(client, h, immich):
    immich["assets"] = [
        _asset("przed", "2019-03-01T10:00:00.000Z"),
        _asset("neapol", "2019-03-10T10:00:00.000Z", (40.84, 14.25)),
        _asset("w-domu", "2019-03-11T10:00:00.000Z", (52.2, 21.0)),
        _asset("bez-gps", "2019-03-11T12:00:00.000Z"),
        _asset("w-koszu", "2019-03-11T13:00:00.000Z", isTrashed=True),
        _asset("film", "2019-03-12T09:00:00.000Z", type="VIDEO"),
    ]
    assert _connect(client, h, immich).status_code == 200
    items, total = lib.query_items(h["uid"], travel_id=h["trip"], order="date_asc")
    assert [i["filename"] for i in items] == ["neapol.jpg", "bez-gps.jpg", "film.jpg"]
    assert items[0]["date"][:16] == "2019-03-10T11:00"  # local time in Naples

    photo = client.get(items[0]["thumbnailPath"])
    assert photo.content == b"\xff\xd8obraz" and photo.headers["content-type"] == "image/jpeg"
    before = len(immich["calls"])
    again = client.get(items[0]["thumbnailPath"], headers={"if-none-match": photo.headers["etag"]})
    assert again.status_code == 304 and len(immich["calls"]) == before
    film = client.get(items[2]["imagePath"], headers={"range": "bytes=1-2"})
    assert film.status_code == 206 and film.content == b"bc" and film.headers["content-range"] == "bytes 1-2/4"
    assert client.get(f"/api/photos/{items[0]['id']}/exif", headers=h["headers"]).status_code == 200

    # a photo deleted in Immich disappears, what was set by hand stays
    client.patch(f"/api/library/items/{items[1]['id']}", headers=h["headers"], json={"favorite": True})
    immich["assets"] = [a for a in immich["assets"] if a["id"] != "neapol"]
    lib.start_scan(h["uid"])
    assert _settle(h["uid"])["removed"] == 1
    items, _ = lib.query_items(h["uid"], travel_id=h["trip"], order="date_asc")
    assert [(i["filename"], i["favorite"]) for i in items] == [("bez-gps.jpg", True), ("film.jpg", False)]


def test_a_failing_server_removes_nothing(client, h, immich):
    immich["assets"] = [_asset("a", "2019-03-11T10:00:00.000Z")]
    _connect(client, h, immich)
    with lib.db() as conn:
        conn.execute("UPDATE library_remotes SET secret='zly'")
    lib.start_scan(h["uid"])
    assert "klucz" in _settle(h["uid"])["error"]
    assert lib.query_items(h["uid"], travel_id=h["trip"])[1] == 1


def test_wrong_key_and_private_address(client, h, immich, monkeypatch):
    r = _connect(client, h, immich, key="zly")
    assert r.status_code == 400 and "klucz API" in r.json()["detail"]
    assert lib.list_folders(h["uid"]) == []
    monkeypatch.setattr("app.api.library.is_trusted", lambda admin: False)
    assert _connect(client, h, immich).status_code == 400
    assert client.get("/api/library/browse", headers=h["headers"]).status_code == 403


def test_the_key_is_encrypted_and_never_shown(client, h, immich):
    _connect(client, h, immich)
    with lib.db() as conn:
        assert "dobry" not in conn.execute("SELECT secret FROM library_remotes").fetchone()[0]
    assert "dobry" not in client.get("/api/library/status", headers=h["headers"]).text


def test_schedule(client, h, immich):
    from datetime import datetime, timedelta, timezone
    _connect(client, h, immich)
    with lib.db() as conn:
        conn.execute("INSERT INTO library_folders (id, user_id, path, label) VALUES ('f', ?, '/nic', 'f')", (h["uid"],))
    night = datetime.now(timezone.utc).replace(hour=3, minute=5) + timedelta(days=2)
    lib._attempts.clear()
    assert "f" not in lib._due(night)[h["uid"]]
    client.put("/api/library/schedule", headers=h["headers"], json={"value": "daily"})
    lib._attempts.clear()
    assert "f" not in lib._due(night.replace(hour=14))[h["uid"]]
    lib._attempts.clear()
    assert "f" in lib._due(night)[h["uid"]]
    assert lib._due(night) == {}
    assert "f" in lib._due(night + timedelta(days=1))[h["uid"]]
    lib.set_schedule(h["uid"], "manual")
