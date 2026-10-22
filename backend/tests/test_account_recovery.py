from urllib.parse import urlparse, parse_qs

from fastapi.testclient import TestClient

import pytest

from app.auth.router import limiter
from app.database import db


@pytest.fixture(autouse=True)
def _no_rate_limits(admin_token):
    global _ADMIN
    _ADMIN = admin_token
    limiter.reset()
    yield
    limiter.reset()


def _auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _token_from(link: str) -> str:
    return parse_qs(urlparse(link).query)["token"][0]


def _register(client: TestClient, name: str) -> int:
    r = client.post("/api/auth/register", json={
        "username": name, "email": f"{name}@test.com", "password": "startpass1",
    })
    assert r.status_code == 200, r.text
    users = client.get("/api/admin/users", headers=_auth(_admin(client))).json()
    return next(u["id"] for u in users if u["username"] == name)


def _admin(client: TestClient) -> str:
    return _ADMIN


def test_activation_link_survives_and_can_be_copied(client: TestClient, admin_token: str):
    uid = _register(client, "recover_a")
    h = _auth(_admin(client))

    approved = client.post(f"/api/admin/users/{uid}/approve", headers=h).json()
    assert approved["email_sent"] is False
    assert approved["activation_link"]

    user = next(u for u in client.get("/api/admin/users", headers=h).json() if u["id"] == uid)
    assert user["status"] == "awaiting_activation"
    assert user["activation_link"] == approved["activation_link"]

    login = client.post("/api/auth/login", json={"username": "recover_a", "password": "startpass1"})
    assert login.status_code == 403
    assert "aktywowane" in login.json()["detail"]

    again = client.post(f"/api/admin/users/{uid}/activation", headers=h, json={"send_email": True}).json()
    assert again["activation_link"] == approved["activation_link"]
    assert again["email_error"]

    fresh = client.post(f"/api/admin/users/{uid}/activation", headers=h,
                        json={"send_email": False, "regenerate": True}).json()
    assert fresh["activation_link"] != approved["activation_link"]
    assert client.get(f"/api/auth/activate?token={_token_from(approved['activation_link'])}").status_code == 400
    assert client.get(f"/api/auth/activate?token={_token_from(fresh['activation_link'])}").status_code == 200

    user = next(u for u in client.get("/api/admin/users", headers=h).json() if u["id"] == uid)
    assert user["status"] == "active"
    assert user["activation_link"] is None


def test_expired_activation_link_is_rejected(client: TestClient, admin_token: str):
    uid = _register(client, "recover_b")
    h = _auth(_admin(client))
    link = client.post(f"/api/admin/users/{uid}/approve", headers=h).json()["activation_link"]
    with db() as conn:
        conn.execute("UPDATE users SET activation_token_expires_at='2000-01-01T00:00:00Z' WHERE id=?", (uid,))
    r = client.get(f"/api/auth/activate?token={_token_from(link)}")
    assert r.status_code == 400 and "wygasł" in r.json()["detail"]
    # Asking for the link again replaces the expired one instead of handing it back.
    new_link = client.post(f"/api/admin/users/{uid}/activation", headers=h, json={"send_email": False}).json()["activation_link"]
    assert new_link != link


def test_admin_reset_link_sets_new_password_and_kills_old_sessions(client: TestClient, admin_token: str):
    uid = _register(client, "recover_c")
    h = _auth(_admin(client))
    client.post(f"/api/admin/users/{uid}/approve", headers=h)
    client.post(f"/api/admin/users/{uid}/activate", headers=h)
    old_token = client.post("/api/auth/login", json={"username": "recover_c", "password": "startpass1"}).json()["access_token"]
    assert client.get("/api/auth/me", headers=_auth(old_token)).status_code == 200

    reset = client.post(f"/api/admin/users/{uid}/password-reset", headers=h, json={"send_email": True}).json()
    assert reset["email_sent"] is False and reset["link"]
    token = _token_from(reset["link"])
    assert client.get(f"/api/auth/reset-password?token={token}").json()["username"] == "recover_c"

    r = client.post("/api/auth/reset-password", json={"token": token, "password": "nowehaslo9"})
    assert r.status_code == 200
    assert client.get("/api/auth/me", headers=_auth(r.json()["access_token"])).status_code == 200
    assert client.get("/api/auth/me", headers=_auth(old_token)).status_code == 401
    # One use only.
    assert client.post("/api/auth/reset-password", json={"token": token, "password": "innehaslo9"}).status_code == 400
    assert client.post("/api/auth/login", json={"username": "recover_c", "password": "nowehaslo9"}).status_code == 200


def test_admin_sets_password_directly_and_edits_profile(client: TestClient, admin_token: str):
    uid = _register(client, "recover_d")
    h = _auth(_admin(client))
    client.post(f"/api/admin/users/{uid}/approve", headers=h)
    client.post(f"/api/admin/users/{uid}/activate", headers=h)

    assert client.post(f"/api/admin/users/{uid}/password", headers=h, json={"password": "abc"}).status_code == 422
    assert client.post(f"/api/admin/users/{uid}/password", headers=h, json={"password": "ustawione1"}).status_code == 200
    assert client.post("/api/auth/login", json={"username": "recover_d", "password": "ustawione1"}).status_code == 200

    r = client.patch(f"/api/admin/users/{uid}", headers=h, json={"email": "admin@test.com"})
    assert r.status_code == 409
    r = client.patch(f"/api/admin/users/{uid}", headers=h, json={"email": "nowy_d@test.com", "username": "recover_d2"})
    assert r.status_code == 200 and r.json()["email"] == "nowy_d@test.com"


def test_forgot_password_does_not_reveal_accounts(client: TestClient):
    a = client.post("/api/auth/forgot-password", json={"email": "nobody@nowhere.test"})
    b = client.post("/api/auth/forgot-password", json={"email": "admin@test.com"})
    assert a.status_code == b.status_code == 200
    assert a.json() == b.json()


def test_change_own_password(client: TestClient, admin_token: str):
    uid = _register(client, "recover_e")
    h = _auth(_admin(client))
    client.post(f"/api/admin/users/{uid}/approve", headers=h)
    client.post(f"/api/admin/users/{uid}/activate", headers=h)
    tok = client.post("/api/auth/login", json={"username": "recover_e", "password": "startpass1"}).json()["access_token"]
    bad = client.post("/api/auth/change-password", headers=_auth(tok), json={"current_password": "x", "new_password": "zmienione1"})
    assert bad.status_code == 400
    ok = client.post("/api/auth/change-password", headers=_auth(tok), json={"current_password": "startpass1", "new_password": "zmienione1"})
    assert ok.status_code == 200
    assert client.get("/api/auth/me", headers=_auth(ok.json()["access_token"])).status_code == 200
