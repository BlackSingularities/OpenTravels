"""Pairing a phone: one-time codes, per-device keys, disconnecting."""
import pytest

from app.auth.router import limiter as auth_limiter
from app.api.devices import limiter
from app.database import db


@pytest.fixture(autouse=True)
def fresh_limits():
    limiter.reset()
    auth_limiter.reset()


@pytest.fixture
def headers(admin_token):
    return {"Authorization": f"Bearer {admin_token}"}


def _pair(client, headers, name="Pixel"):
    created = client.post("/api/devices/code", headers=headers).json()
    r = client.post("/api/devices/pair", json={"code": created["code"], "name": name, "appVersion": "2.0.0"})
    assert r.status_code == 200
    return created, r.json()["token"]


def test_code_connects_one_phone_once(client, headers):
    created, key = _pair(client, headers)
    assert created["url"].endswith("/pair#" + created["code"])
    assert client.post("/api/devices/pair", json={"code": created["code"]}).status_code == 403
    phone = {"Authorization": f"Bearer {key}"}
    assert client.get("/api/travels", headers=phone).status_code == 200
    assert client.get("/api/instance", headers=phone).json()["modules"]["mobile"] is True
    device = next(d for d in client.get("/api/devices", headers=headers).json() if d["name"] == "Pixel")
    assert device["appVersion"] == "2.0.0" and device["lastSeenAt"]
    assert client.delete(f"/api/devices/{device['id']}", headers=headers).status_code == 200
    assert client.get("/api/travels", headers=phone).status_code == 401


def test_code_may_be_typed_sloppily_but_must_be_fresh(client, headers):
    code = client.post("/api/devices/code", headers=headers).json()["code"]
    with db() as conn:
        conn.execute("UPDATE pairing_codes SET expires_at='2020-01-01T00:00:00Z'")
    assert client.post("/api/devices/pair", json={"code": code}).status_code == 403
    old = client.post("/api/devices/code", headers=headers).json()["code"]
    code = client.post("/api/devices/code", headers=headers).json()["code"]
    assert client.post("/api/devices/pair", json={"code": old}).status_code == 403
    assert client.post("/api/devices/pair", json={"code": " " + code.lower().replace("-", " ")}).status_code == 200


def test_secrets_are_not_stored(client, headers):
    created, key = _pair(client, headers)
    with db() as conn:
        dump = [tuple(r) for t in ("devices", "pairing_codes") for r in conn.execute(f"SELECT * FROM {t}")]
    assert key not in str(dump) and created["code"].replace("-", "") not in str(dump)


def test_password_session_swaps_for_a_key_and_can_leave(client, headers):
    key = client.post("/api/devices", headers=headers, json={"name": "Stary telefon", "appVersion": "1.3"}).json()["token"]
    phone = {"Authorization": f"Bearer {key}"}
    assert client.post("/api/devices", headers=phone, json={"appVersion": "1.4"}).json()["token"] == key
    assert next(d for d in client.get("/api/devices", headers=phone).json() if d["name"] == "Stary telefon")["appVersion"] == "1.4"
    assert client.delete("/api/devices/current", headers=phone).status_code == 200
    assert client.get("/api/travels", headers=phone).status_code == 401


def test_disabled_module_locks_phones_out(client, headers):
    _, key = _pair(client, headers)
    phone = {"Authorization": f"Bearer {key}"}
    client.put("/api/settings/modules", headers=headers, json={"mobile": False})
    try:
        assert client.get("/api/travels", headers=phone).status_code == 401
        assert client.get("/api/devices", headers=headers).status_code == 404
    finally:
        client.put("/api/settings/modules", headers=headers, json={"mobile": True})
    assert client.get("/api/travels", headers=phone).status_code == 200


def test_guessing_is_limited(client):
    codes = [client.post("/api/devices/pair", json={"code": "AAAA-AAAA"}).status_code for _ in range(12)]
    assert codes[0] == 403 and codes[-1] == 429
