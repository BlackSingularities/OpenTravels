"""Statistics for one year or one trip count only that part of the data."""
from fastapi.testclient import TestClient

from app.services import editor_service as svc


def test_statistics_by_year_and_by_trip(client: TestClient, admin_token: str):
    h = {"Authorization": f"Bearer {admin_token}"}
    uid = client.get("/api/auth/me", headers=h).json()["id"]
    a = svc.create_travel(uid, {"name": "Rok A", "startDate": "2041-05-01", "endDate": "2041-05-05", "countries": ["Włochy"]})
    b = svc.create_travel(uid, {"name": "Rok B", "startDate": "2042-07-01", "endDate": "2042-07-10", "countries": ["Kanada"]})
    svc.create_car_trip(uid, a, {"from": "Turyn", "to": "Mediolan", "date": "2041-05-02", "distance": 140})
    svc.create_car_trip(uid, b, {"from": "Toronto", "to": "Ottawa", "date": "2042-07-03", "distance": 450})

    whole = client.get("/api/statistics", headers=h).json()["general"]
    y23 = client.get("/api/statistics?year=2041", headers=h).json()["general"]
    one = client.get(f"/api/statistics?travel={b}", headers=h).json()["general"]
    assert whole["totalTravels"] >= 2
    assert y23["totalTravels"] == 1 and one["totalTravels"] == 1
    tx = client.get(f"/api/statistics/transport?travel={b}", headers=h).json()
    assert tx["totalCarKm"] == 450
    assert client.get("/api/statistics/transport?year=2041", headers=h).json()["totalCarKm"] == 140
