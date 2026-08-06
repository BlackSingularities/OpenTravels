from dataclasses import replace

from fastapi.testclient import TestClient

from app.services.subscription_service import record_usage, status_for
from app.services.user_service import get_demo_user


def _demo_headers(client: TestClient) -> dict[str, str]:
    token = client.get("/api/auth/demo").json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_demo_can_see_status_but_premium_features_are_locked(client: TestClient):
    response = client.get("/api/subscription/me", headers=_demo_headers(client))

    assert response.status_code == 200
    status = response.json()
    assert status["tier"] == "free"
    assert status["isDemo"] is True
    assert status["features"]["planner"] is False
    assert status["features"]["ai_editor"] is False
    assert status["features"]["bulk_editor"] is False
    assert status["features"]["gpx_editor"] is False
    assert status["features"]["statistics"] is False


def test_demo_cannot_generate_plan_or_open_statistics(client: TestClient):
    headers = _demo_headers(client)

    generate = client.post("/api/planner/generate", headers=headers, json={})
    statistics = client.get("/api/statistics", headers=headers)

    assert generate.status_code in {402, 403}
    assert statistics.status_code == 402


def test_monthly_ai_usage_is_reported_and_admin_is_unlimited(client: TestClient):
    demo = get_demo_user()
    premium = replace(demo, is_demo=False, plan_tier="premium", ai_limit_override_usd=None)
    record_usage(premium.id, 0.75, "test")

    premium_status = status_for(premium)
    assert premium_status["ai"]["limitUsd"] == 3.0
    assert premium_status["ai"]["usedUsd"] >= 0.75
    assert premium_status["ai"]["remainingUsd"] <= 2.25
    assert premium_status["ai"]["renewsAt"].endswith("T00:00:00Z")

    admin_status = status_for(replace(premium, is_admin=True))
    assert admin_status["tier"] == "admin"
    assert admin_status["ai"]["unlimited"] is True
    assert admin_status["ai"]["limitUsd"] is None


def test_checkout_is_explicitly_non_transactional(client: TestClient):
    response = client.post("/api/subscription/checkout", headers=_demo_headers(client))

    assert response.status_code == 200
    assert response.json()["ok"] is False
    assert response.json()["code"] == "PAYMENTS_NOT_CONNECTED"
