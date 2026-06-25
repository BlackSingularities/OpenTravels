from fastapi.testclient import TestClient


def test_first_register_becomes_admin(client: TestClient, admin_token: str):
    assert admin_token  # fixture zarejestrował admina i dostał token


def test_login_success(client: TestClient):
    r = client.post("/api/auth/login", json={
        "username": "admin_test",
        "password": "testpass123",
    })
    assert r.status_code == 200
    assert "access_token" in r.json()


def test_login_wrong_password(client: TestClient):
    r = client.post("/api/auth/login", json={
        "username": "admin_test",
        "password": "zlehalo",
    })
    assert r.status_code == 401


def test_login_nonexistent_user(client: TestClient):
    r = client.post("/api/auth/login", json={
        "username": "ghost",
        "password": "anything",
    })
    assert r.status_code == 401


def test_register_duplicate_username(client: TestClient):
    r = client.post("/api/auth/register", json={
        "username": "admin_test",
        "email": "other@test.com",
        "password": "testpass123",
    })
    assert r.status_code == 409


def test_register_duplicate_email(client: TestClient):
    r = client.post("/api/auth/register", json={
        "username": "other_user",
        "email": "admin@test.com",
        "password": "testpass123",
    })
    assert r.status_code == 409


def test_register_password_too_short(client: TestClient):
    r = client.post("/api/auth/register", json={
        "username": "newuser",
        "email": "new@test.com",
        "password": "abc",
    })
    assert r.status_code == 422


def test_me_authenticated(client: TestClient, admin_token: str):
    r = client.get("/api/auth/me", headers={"Authorization": f"Bearer {admin_token}"})
    assert r.status_code == 200
    data = r.json()
    assert data["username"] == "admin_test"
    assert data["is_admin"] is True


def test_me_unauthenticated(client: TestClient):
    r = client.get("/api/auth/me")
    assert r.status_code == 401


def test_auth_status(client: TestClient):
    r = client.get("/api/auth/status")
    assert r.status_code == 200
    assert "setup_required" in r.json()
