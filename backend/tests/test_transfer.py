"""Export of a trip and of the account, and the way back."""
import io
import json
import time
import zipfile

import pytest

from app.config import settings
from app.database import db
from app.services import transfer_service as svc


@pytest.fixture
def h(admin_token):
    return {"Authorization": f"Bearer {admin_token}"}


@pytest.fixture
def uid(client, h):
    return client.get("/api/auth/me", headers=h).json()["id"]


@pytest.fixture
def trip(client, h, uid):
    """A trip with a photo, a track, and an activity linked to a transport."""
    from PIL import Image
    folder = settings.images_path / "uploads" / str(uid) / "photos"
    folder.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", (30, 20), (9, 9, 9)).save(folder / "0123456789ab_morze.jpg")
    gpx = settings.data_path / "assets" / "gpx" / "uploads" / str(uid)
    gpx.mkdir(parents=True, exist_ok=True)
    (gpx / "slad.gpx").write_text("<gpx/>")
    photo = f"/api/images/uploads/{uid}/photos/0123456789ab_morze.jpg"
    travel = {
        "id": "wycieczka-2018", "name": "Wycieczka 2018", "startDate": "2018-05-01", "endDate": "2018-05-03",
        "coverImage": photo, "timeline": [{"name": "stare"}],
        "accommodation": [{"id": "n1", "photos": [photo, "/api/images/nie-ma.jpg"]}],
    }
    rows = {
        "other_transports": {"id": "przejazd-2018", "type": "train", "gpxUrl": f"/api/gpx/uploads/{uid}/slad.gpx", "pricePln": 12.5},
        "expenses": {"id": "wejscie-2018", "kind": "activity", "name": "Zamek", "linkedTransportId": "przejazd-2018",
                     "attachments": ["/api/images/../../data/travels.db"]},
        "photos": {"id": "zdjecie-2018", "url": photo, "thumbnailPath": photo},
    }
    with db() as conn:
        conn.execute("INSERT INTO travels (id, user_id, data) VALUES (?,?,?)", (travel["id"], uid, json.dumps(travel)))
        for table, data in rows.items():
            conn.execute(f"INSERT INTO {table} (id, user_id, travel_id, data) VALUES (?,?,?,?)",
                         (data["id"], uid, travel["id"], json.dumps({**data, "travelId": travel["id"]})))
    yield travel["id"]
    with db() as conn:
        for table in ("travels", *rows):
            conn.execute(f"DELETE FROM {table} WHERE user_id=?", (uid,))


def _export(client, h, **body) -> bytes:
    answer = client.get(client.post("/api/transfer/export", headers=h, json=body).json()["url"])
    assert answer.status_code == 200
    return answer.content


def _send(client, h, content: bytes) -> str:
    token = client.post("/api/transfer/import", headers=h).json()["id"]
    half = len(content) // 2
    for at, part in ((0, content[:half]), (half, content[half:])):
        assert client.put(f"/api/transfer/import/{token}?offset={at}", headers=h, content=part).status_code == 200
    return token


def _import(client, h, token, ids, plans=False) -> dict:
    client.post(f"/api/transfer/import/{token}", headers=h, json={"travelIds": ids, "plans": plans})
    for _ in range(200):
        state = client.get(f"/api/transfer/import/{token}/progress", headers=h).json()
        if not state["running"]:
            return state
        time.sleep(0.02)
    raise AssertionError("import trwa")


def _rows(table, uid):
    with db() as conn:
        return {r["id"]: json.loads(r["data"]) for r in conn.execute(f"SELECT id, data FROM {table} WHERE user_id=?", (uid,))}


def _zip(manifest: dict, data: dict | None = None, files: tuple = ()) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("manifest.json", json.dumps(manifest))
        z.writestr("data.json", json.dumps(data or {}))
        for name in files:
            z.writestr(name, "<script>")
    return buf.getvalue()


def test_round_trip_keeps_everything(client, h, uid, trip):
    content = _export(client, h, travelId=trip, photos=True)
    names = zipfile.ZipFile(io.BytesIO(content)).namelist()
    assert sum(n.startswith("files/") for n in names) == 2 and not any("travels.db" in n for n in names)
    old_url = _rows("photos", uid)["zdjecie-2018"]["url"]
    with db() as conn:
        for table in ("travels", "other_transports", "expenses", "photos"):
            conn.execute(f"DELETE FROM {table} WHERE user_id=?", (uid,))

    token = _send(client, h, content)
    seen = client.get(f"/api/transfer/import/{token}", headers=h).json()["travels"]
    assert len(seen) == 1 and seen[0]["name"] == "Wycieczka 2018" and not seen[0]["exists"]
    assert [seen[0][k] for k in ("transport", "expenses", "photos", "stays")] == [1, 1, 1, 1]
    state = _import(client, h, token, [trip])
    assert state["error"] is None and state["result"]["photos"] == 1 and state["done"] == state["total"]

    travel = _rows("travels", uid)[trip]
    assert "timeline" not in travel and len(travel["accommodation"][0]["photos"]) == 1
    assert _rows("expenses", uid)["wejscie-2018"]["linkedTransportId"] == "przejazd-2018"
    assert _rows("other_transports", uid)["przejazd-2018"]["pricePln"] == 12.5
    url = _rows("photos", uid)["zdjecie-2018"]["url"]
    assert url.endswith("_morze.jpg") and url != old_url
    photo = client.get("/api/photos/zdjecie-2018", headers=h).json()
    assert client.get(photo["imagePath"]).status_code == 200 and client.get(photo["thumbnailPath"]).status_code == 200
    assert client.get(f"/api/transfer/import/{token}", headers=h).status_code == 400  # the archive is gone


def test_second_import_is_a_copy_with_its_own_ids(client, h, uid, trip):
    token = _send(client, h, _export(client, h, travelId=trip, photos=False))
    seen = client.get(f"/api/transfer/import/{token}", headers=h).json()["travels"][0]
    assert seen["exists"] and seen["photos"] == 0
    assert _import(client, h, token, [trip])["error"] is None
    travels, expenses, transports = (_rows(t, uid) for t in ("travels", "expenses", "other_transports"))
    assert len(travels) == len(expenses) == len(transports) == 2
    copy = next(i for i in travels if i != trip)
    activity = next(e for i, e in expenses.items() if i != "wejscie-2018")
    linked = activity["linkedTransportId"]
    assert activity["travelId"] == copy and linked != "przejazd-2018" and transports[linked]["travelId"] == copy


def test_a_crafted_archive_gets_nothing(client, h, uid, trip):
    travel = {
        "id": "obca", "name": "Obca", "startDate": "2017-01-01", "coverImage": "/api/images/uploads/99/photos/cudze.jpg",
        "attachments": ["file:../../zly.html", "file:a/zly.html", "file:a/../../../zly.pdf"],
    }
    files = ("files/../../zly.html", "files/a/zly.html", "files/a/../../../zly.pdf")
    token = _send(client, h, _zip({"app": "OpenTravels", "format": 1}, {"travels": [travel]}, files))
    assert _import(client, h, token, ["obca"])["result"]["skippedFiles"] == 2
    saved = _rows("travels", uid)["obca"]
    assert saved["coverImage"] is None and len(saved["attachments"]) == 1
    assert saved["attachments"][0].startswith(f"/api/images/uploads/{uid}/") and ".." not in saved["attachments"][0]


def test_wrong_files_and_links_are_refused(client, h, uid, monkeypatch):
    for content in (b"to nie zip", _zip({"app": "Inne"}), _zip({"app": "OpenTravels", "format": 99})):
        token = _send(client, h, content)
        assert client.get(f"/api/transfer/import/{token}", headers=h).status_code == 400
        assert client.delete(f"/api/transfer/import/{token}", headers=h).status_code == 200
    assert client.get("/api/transfer/export/nie-ma").status_code == 404
    assert client.post("/api/transfer/export", headers=h, json={"travelId": "nie-ma"}).status_code == 400
    url = client.post("/api/transfer/export", headers=h, json={}).json()["url"]
    key = url.rsplit("/", 1)[1]
    svc._tickets[key] = (time.time() - 1, *svc._tickets[key][1:])
    assert client.get(url).status_code == 404


def test_account_export_holds_trips_only(client, h, uid, trip):
    archive = zipfile.ZipFile(io.BytesIO(_export(client, h, photos=False)))
    assert set(json.loads(archive.read("data.json"))) == {
        "travels", "flights", "car_trips", "other_transports", "expenses", "recordings", "travel_plans",
    }
