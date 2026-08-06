from fastapi.testclient import TestClient


def _make_travel(client: TestClient, headers: dict) -> str:
    r = client.post(
        "/api/editor/travels",
        json={
            "name": "Japonia test",
            "startDate": "2024-03-20",
            "endDate": "2024-03-24",
            "countries": ["Japonia"],
            "visitedCities": [{"country": "Japonia", "city": "Tokio", "dates": ["2024-03-20"]}],
            "accommodation": [{
                "id": "acc-tokyo",
                "name": "Hotel Shinjuku",
                "city": "Tokio",
                "checkIn": "2024-03-20T15:00",
                "checkOut": "2024-03-23T11:00",
                "price": 1200,
                "currency": "PLN",
            }],
        },
        headers=headers,
    )
    assert r.status_code == 200
    return r.json()["id"]


def test_summary_metrics_counts_cities_nights_and_costs(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    travel_id = _make_travel(client, headers)

    client.post(
        f"/api/editor/travels/{travel_id}/expenses",
        json={"kind": "activity", "name": "Senso-ji", "date": "2024-03-21", "location": "Tokio",
              "price": 100, "currency": "PLN", "category": "atrakcje"},
        headers=headers,
    )

    r = client.get(f"/api/travels/{travel_id}/summary-metrics", headers=headers)
    assert r.status_code == 200
    metrics = r.json()

    assert metrics["days"] == 5
    assert metrics["counts"]["cities"] == 1
    assert metrics["counts"]["nights"] == 3
    assert metrics["counts"]["activities"] == 1
    assert metrics["cost"]["totalPln"] == 1300
    assert metrics["cities"][0]["city"] == "Tokio"
    assert metrics["cities"][0]["activities"] == 1
    # One row per calendar day, so the daily chart has no gaps.
    assert len(metrics["daily"]) == 5


def test_summary_metrics_404_for_unknown_travel(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    r = client.get("/api/travels/does-not-exist/summary-metrics", headers=headers)
    assert r.status_code == 404


def test_summary_survives_a_metadata_save(client: TestClient, admin_token: str):
    """The basic-info step PUTs travel metadata without the summary key — the
    summary must not be collateral damage."""
    headers = {"Authorization": f"Bearer {admin_token}"}
    travel_id = _make_travel(client, headers)

    r = client.put(
        f"/api/editor/travels/{travel_id}/summary",
        json={"headline": "Tokio i Kioto", "places": [{"city": "Tokio", "intro": "Stolica Japonii."}]},
        headers=headers,
    )
    assert r.status_code == 200

    client.put(
        f"/api/editor/travels/{travel_id}",
        json={"name": "Japonia test", "startDate": "2024-03-20", "endDate": "2024-03-24"},
        headers=headers,
    )

    summary = client.get(f"/api/travels/{travel_id}", headers=headers).json().get("summary") or {}
    assert summary["headline"] == "Tokio i Kioto"
    assert summary["places"][0]["city"] == "Tokio"
    assert summary.get("editedAt")


def test_summary_patch_merges_section_by_section(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    travel_id = _make_travel(client, headers)

    client.put(f"/api/editor/travels/{travel_id}/summary", json={"headline": "A", "practical": {"tipping": "brak"}}, headers=headers)
    client.put(f"/api/editor/travels/{travel_id}/summary", json={"places": [{"city": "Kioto"}]}, headers=headers)

    summary = client.get(f"/api/travels/{travel_id}", headers=headers).json()["summary"]
    assert summary["headline"] == "A"
    assert summary["practical"]["tipping"] == "brak"
    assert summary["places"][0]["city"] == "Kioto"


def test_summary_generate_rejects_unknown_scope(client: TestClient, admin_token: str):
    headers = {"Authorization": f"Bearer {admin_token}"}
    travel_id = _make_travel(client, headers)
    r = client.post(f"/api/editor/travels/{travel_id}/summary/generate", json={"scope": "wymyslony"}, headers=headers)
    assert r.status_code == 400
