"""Admin panel read endpoints: per-user stats, AI usage, activity, shares, system."""


def _h(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def test_admin_insight_endpoints_respond(client, admin_token):
    for path in ("/api/admin/users/stats", "/api/admin/ai-usage", "/api/admin/activity",
                 "/api/admin/backups", "/api/admin/invites", "/api/admin/system", "/api/admin/analytics"):
        r = client.get(path, headers=_h(admin_token))
        assert r.status_code == 200, f"{path}: {r.text}"


def test_users_stats_shape(client, admin_token):
    rows = client.get("/api/admin/users/stats", headers=_h(admin_token)).json()
    assert rows, "admin account should be listed"
    row = rows[0]
    for key in ("userId", "travels", "photos", "transports", "storageBytes", "ai", "countries"):
        assert key in row
    assert set(row["ai"]) == {"monthUsd", "monthOps", "totalUsd", "lastAt"}


def test_system_reports_tables_and_storage(client, admin_token):
    data = client.get("/api/admin/system", headers=_h(admin_token)).json()
    assert "users" in data["database"]["tables"]
    assert {s["key"] for s in data["storage"]} >= {"db", "photos", "tickets", "gpx"}
    assert data["app"]["uptimeSeconds"] >= 0


def test_activity_contains_registration(client, admin_token):
    events = client.get("/api/admin/activity", headers=_h(admin_token)).json()
    assert any(e["kind"] == "registered" for e in events)


def test_revoke_missing_share_is_404(client, admin_token):
    r = client.delete("/api/admin/invites/999999", headers=_h(admin_token))
    assert r.status_code == 404


def test_insights_require_admin(client):
    assert client.get("/api/admin/system").status_code in (401, 403)
