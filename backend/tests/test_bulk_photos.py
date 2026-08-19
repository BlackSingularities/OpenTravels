import base64

from fastapi.testclient import TestClient

# 1x1 transparent PNG — enough to pass the upload endpoint's type/size checks.
_PNG_BYTES = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
)


def _demo_headers(client: TestClient) -> dict[str, str]:
    token = client.get("/api/auth/demo").json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _create_travel(client: TestClient, headers: dict[str, str], name: str) -> str:
    r = client.post("/api/editor/travels", json={"name": name}, headers=headers)
    assert r.status_code == 200
    return r.json()["id"]


def _upload_photo(client: TestClient, headers: dict[str, str], travel_id: str, filename: str) -> str:
    r = client.post(
        "/api/editor/photos/upload",
        headers=headers,
        files={"file": (filename, _PNG_BYTES, "image/png")},
        data={"travel_id": travel_id},
    )
    assert r.status_code == 200, r.text
    return r.json()["id"]


def test_bulk_set_and_clear_photo_coordinates(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    travel_id = _create_travel(client, headers, "Bulk photos — coords")
    id_a = _upload_photo(client, headers, travel_id, "a.png")
    id_b = _upload_photo(client, headers, travel_id, "b.png")

    r = client.put(
        "/api/bulk/photos/coordinates",
        headers=headers,
        json={"ids": [id_a, id_b], "coordinates": [52.2297, 21.0122]},
    )
    assert r.status_code == 200
    assert r.json()["updated"] == 2

    for pid in (id_a, id_b):
        photo = client.get(f"/api/photos/{pid}", headers=headers).json()
        assert photo["coordinates"] == [52.2297, 21.0122]

    r = client.put(
        "/api/bulk/photos/coordinates",
        headers=headers,
        json={"ids": [id_a], "coordinates": None},
    )
    assert r.status_code == 200
    assert r.json()["updated"] == 1
    assert client.get(f"/api/photos/{id_a}", headers=headers).json()["coordinates"] is None
    assert client.get(f"/api/photos/{id_b}", headers=headers).json()["coordinates"] == [52.2297, 21.0122]


def test_bulk_reassign_photos_to_another_travel(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    travel_a = _create_travel(client, headers, "Bulk photos — reassign from")
    travel_b = _create_travel(client, headers, "Bulk photos — reassign to")
    photo_id = _upload_photo(client, headers, travel_a, "c.png")

    r = client.put(
        "/api/bulk/photos/reassign",
        headers=headers,
        json={"ids": [photo_id], "travel_id": travel_b},
    )
    assert r.status_code == 200
    assert r.json()["moved"] == 1

    moved = [p["id"] for p in client.get(f"/api/travels/{travel_b}/photos", headers=headers).json()]
    remaining = [p["id"] for p in client.get(f"/api/travels/{travel_a}/photos", headers=headers).json()]
    assert photo_id in moved
    assert photo_id not in remaining


def test_bulk_delete_photos(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    travel_id = _create_travel(client, headers, "Bulk photos — delete")
    photo_id = _upload_photo(client, headers, travel_id, "d.png")

    r = client.request("DELETE", "/api/bulk/photos", headers=headers, json={"ids": [photo_id]})
    assert r.status_code == 200
    assert r.json()["deleted"] == 1
    assert client.get(f"/api/photos/{photo_id}", headers=headers).status_code == 404


def test_bulk_photo_endpoints_reject_demo(client: TestClient):
    # Demo is read-only, so get_writable_user rejects it (403) before the
    # bulk_editor premium check would ever run — same as every other /api/bulk/* route.
    headers = _demo_headers(client)
    r = client.put("/api/bulk/photos/coordinates", headers=headers, json={"ids": ["x"], "coordinates": None})
    assert r.status_code == 403
