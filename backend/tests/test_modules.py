"""Each module switched on and off, and the rules of the first-run wizard."""
import sqlite3

import pytest

from app import instance, modules
from app.database import SCHEMA
from app.schema_migrations import MIGRATIONS, migrate

# One route per module that must vanish with it.
PROBES = {
    "ai": ("GET", "/api/planner/plans"),
    "mail": ("POST", "/api/auth/forgot-password"),
    "reminders": ("GET", "/api/reminders"),
    "documents": ("GET", "/api/documents"),
    "inbox": ("GET", "/api/mailbox"),
    "library": ("GET", "/api/library/status"),
    "photo_upload": ("POST", "/api/editor/photos/upload"),
    "recorder": ("GET", "/api/recorder/recordings"),
    "mobile": ("GET", "/api/devices"),
}


@pytest.fixture
def headers(admin_token):
    return {"Authorization": f"Bearer {admin_token}"}


@pytest.fixture
def switch(client, headers):
    def _switch(module_id, on):
        r = client.put("/api/settings/modules", headers=headers, json={module_id: on})
        assert r.status_code == 200
        return {m["id"]: m for m in r.json()}[module_id]

    yield _switch
    client.put("/api/settings/modules", headers=headers, json={m.id: True for m in modules.MODULES})


@pytest.mark.parametrize("module_id", list(modules.BY_ID))
def test_module_on_and_off(client, headers, switch, module_id):
    assert client.get("/api/instance", headers=headers).json()["modules"][module_id] is True
    state = switch(module_id, False)
    assert state["active"] is False
    assert client.get("/api/instance", headers=headers).json()["modules"][module_id] is False
    if module_id in PROBES:
        method, path = PROBES[module_id]
        assert client.request(method, path, headers=headers).status_code == 404
        switch(module_id, True)
        assert client.request(method, path, headers=headers).status_code != 404


def test_every_module_route_matches_a_real_route(client):
    """A renamed endpoint must not silently escape its module."""
    import re
    paths = [re.sub(r"\{[^}]+\}", "x", p) for p in client.get("/openapi.json").json()["paths"]]
    for module in modules.MODULES:
        for pattern in module.routes + module.config_routes:
            assert any(re.fullmatch(pattern, p) for p in paths), f"{module.id}: {pattern}"


def test_unconfigured_ai_is_inactive_but_can_be_configured(client, headers, monkeypatch):
    monkeypatch.setattr("app.services.ai_providers.get_ai_settings", lambda mask_secret=False: {})
    assert client.get("/api/planner/plans", headers=headers).status_code == 404
    assert client.get("/api/settings/ai", headers=headers).status_code == 200


def test_library_frames_disappear_with_the_module(client, switch):
    from app.services import library_service
    switch("library", False)
    assert library_service.query_items(1) == ([], 0)
    assert library_service.map_pins(1) == []


def test_unknown_module_is_refused(client, headers):
    assert client.put("/api/settings/modules", headers=headers, json={"nope": True}).status_code == 422


def test_modules_are_hidden_from_strangers(client, admin_token):
    assert "modules" not in client.get("/api/instance").json()


def test_wizard_runs_once(client, admin_token):
    r = client.post("/api/setup", json={
        "username": "intruder", "email": "x@example.com", "password": "password123",
        "mode": "solo", "access": "lan", "baseUrl": "http://testserver"})
    assert r.status_code == 409


@pytest.mark.parametrize("access,url,ok", [
    ("lan", "http://192.168.1.5:8080", True),
    ("vpn", "http://travels.home.arpa/travels", True),
    ("internet", "https://podroze.example.com", True),
    ("internet", "http://podroze.example.com", False),
    ("internet", "https://192.168.1.5", False),
    ("internet", "https://nas.local", False),
    ("lan", "podroze.example.com", False),
    ("lan", "javascript:alert(1)", False),
])
def test_address_has_to_fit_the_access(access, url, ok):
    if ok:
        instance.check_address(access, url)
    else:
        with pytest.raises(instance.InstanceError):
            instance.check_address(access, url)


def test_internet_access_asks_for_more(client, headers):
    try:
        r = client.put("/api/settings/instance", headers=headers, json={"access": "internet", "baseUrl": "https://podroze.example.com"})
        assert r.status_code == 200
        assert client.get("/api/instance").json()["minPassword"] == 10
        assert instance.login_limit().startswith("5/minute")
    finally:
        client.put("/api/settings/instance", headers=headers, json={"access": "lan", "baseUrl": "http://testserver"})


def test_household_invitation_shares_trips_and_works_once(client, headers):
    from app.auth.router import limiter
    from app.services.user_service import get_effective_user_id, get_user_by_username
    limiter.reset()
    client.put("/api/settings/instance", headers=headers, json={"mode": "household"})
    try:
        body = {"username": "partner", "email": "partner@example.com", "password": "password123"}
        assert client.post("/api/auth/register", json=body).status_code == 403
        link = client.post("/api/admin/invites", headers=headers).json()["link"]
        token = link.split("invite=")[1]
        assert client.get("/api/auth/invite", params={"token": token}).json()["valid"] is True
        r = client.post("/api/auth/register", json={**body, "invite": token})
        assert r.status_code == 200 and r.json()["access_token"]
        partner, admin = get_user_by_username("partner"), get_user_by_username("admin_test")
        assert get_effective_user_id(partner.id) == admin.id
        again = client.post("/api/auth/register", json={**body, "username": "other", "email": "o@example.com", "invite": token})
        assert again.status_code == 403
        # other accounts exist, so the app cannot pretend there is one person
        assert client.put("/api/settings/instance", headers=headers, json={"mode": "solo"}).status_code == 422
        assert client.delete(f"/api/admin/users/{partner.id}", headers=headers).status_code == 200
    finally:
        client.put("/api/settings/instance", headers=headers, json={"mode": "independent"})


def test_daily_backup_is_written_once_a_day(client, headers):
    from app.services import backup_service
    client.put("/api/settings/instance", headers=headers, json={"backupDaily": True})
    assert backup_service.run_if_due() is True
    assert backup_service.run_if_due() is False
    client.put("/api/settings/instance", headers=headers, json={"backupDaily": False})


# ── upgrade of an installation older than the wizard ─────────────────────────

def _old_database(tmp_path, linked):
    path = tmp_path / "data" / "app.db"
    path.parent.mkdir()
    conn = sqlite3.connect(path)
    conn.executescript(SCHEMA)
    conn.close()
    migrate(path, fresh=True, migrations=MIGRATIONS[:1])
    conn = sqlite3.connect(path)
    conn.executemany(
        "INSERT INTO users (id,email,username,hashed_password,is_active,is_approved,is_admin,is_demo,data_owner_user_id) VALUES (?,?,?,'x',1,1,?,?,?)",
        [(1, "a@x", "a", 1, 0, None), (2, "d@x", "demo", 0, 1, None)] + ([(3, "b@x", "b", 0, 0, 1)] if linked else []))
    conn.executemany("INSERT INTO travels (id,user_id,data) VALUES (?,?,'{}')", [("mine", 1), ("demo-1", 2), ("demo-2", 2)])
    conn.execute("INSERT INTO photos (id,user_id,data) VALUES ('p',1,'{}')")
    conn.commit()
    conn.close()
    return path


@pytest.mark.parametrize("linked,mode", [(True, "household"), (False, "solo")])
def test_upgrade_removes_only_the_demo_and_skips_the_wizard(tmp_path, linked, mode):
    path = _old_database(tmp_path, linked)
    assert 2 in migrate(path)
    conn = sqlite3.connect(path)
    assert [r[0] for r in conn.execute("SELECT id FROM travels")] == ["mine"]
    assert conn.execute("SELECT COUNT(*) FROM photos").fetchone()[0] == 1
    assert conn.execute("SELECT COUNT(*) FROM users WHERE username='demo'").fetchone()[0] == 0
    stored = dict(conn.execute("SELECT key, value FROM app_settings").fetchall())
    assert stored["instance_setup_done"] == "1" and stored["instance_mode"] == mode
    # What the old version had stays on; later modules wait for a decision.
    assert {k for k in stored if k.startswith("instance_module_")} == {
        f"instance_module_{m}" for m in ("ai", "mail", "library", "photo_upload", "recorder", "mobile")}
    conn.close()
