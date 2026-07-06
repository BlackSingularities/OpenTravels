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


def test_create_travel_requires_auth(client: TestClient):
    r = client.post("/api/editor/travels", json={"title": "Test"})
    assert r.status_code == 401


def test_get_nonexistent_travel(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    r = client.get("/api/travels/nonexistent-id-xyz", headers=headers)
    assert r.status_code == 404


def test_public_share_hides_pdf_attachments(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}

    r = client.post(
        "/api/editor/travels",
        json={
            "name": "Public PDF test",
            "accommodation": [{
                "id": "acc-pdf-test",
                "name": "Hotel",
                "photos": ["/api/images/uploads/hotel.jpg", "/api/images/uploads/private.pdf"],
            }],
            "timeline": [{
                "id": "act-pdf-test",
                "type": "activity",
                "name": "Atrakcja",
                "date": "2026-01-01",
                "photos": ["/api/images/uploads/activity.jpg", "/api/images/uploads/activity.pdf"],
            }],
        },
        headers=headers,
    )
    assert r.status_code == 200
    travel_id = r.json()["id"]

    r = client.post(
        f"/api/editor/travels/{travel_id}/flights",
        json={
            "from": {"city": "WAW"},
            "to": {"city": "BER"},
            "ticketUrls": ["/api/tickets/boarding-pass.pdf", "/api/tickets/boarding-pass.png"],
        },
        headers=headers,
    )
    assert r.status_code == 200

    r = client.post(f"/api/travels/{travel_id}/share", json={}, headers=headers)
    assert r.status_code == 200
    token = r.json()["token"]

    public_travel = client.get(f"/api/public/travel/{token}").json()
    assert public_travel["accommodation"][0]["photos"] == ["/api/images/uploads/hotel.jpg"]

    public_timeline = client.get(f"/api/public/travel/{token}/timeline").json()
    activity = next(item for item in public_timeline if item.get("id") == "act-pdf-test")
    assert activity["photos"] == ["/api/images/uploads/activity.jpg"]

    public_transport = client.get(f"/api/public/travel/{token}/transport").json()
    ticket_urls = [
        url
        for flight in public_transport["flights"]
        for url in flight.get("ticketUrls", [])
    ]
    assert "/api/tickets/boarding-pass.pdf" not in ticket_urls
    assert "/api/tickets/boarding-pass.png" in ticket_urls
