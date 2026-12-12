from fastapi.testclient import TestClient


def test_list_travels_requires_auth(client: TestClient):
    r = client.get("/api/travels")
    assert r.status_code == 401


def test_create_and_list_travel(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}

    r = client.post("/api/editor/travels", json={"name": "Portugalia 2025"}, headers=headers)
    assert r.status_code == 200
    assert "id" in r.json()

    r = client.get("/api/travels", headers=headers)
    assert r.status_code == 200
    travels = r.json()
    assert isinstance(travels, list)
    names = [t.get("name") for t in travels]
    assert "Portugalia 2025" in names
    created = next(t for t in travels if t.get("name") == "Portugalia 2025")
    assert created["expenseCount"] == 0


def test_create_travel_requires_auth(client: TestClient):
    r = client.post("/api/editor/travels", json={"title": "Test"})
    assert r.status_code == 401


def test_get_nonexistent_travel(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    r = client.get("/api/travels/nonexistent-id-xyz", headers=headers)
    assert r.status_code == 404
