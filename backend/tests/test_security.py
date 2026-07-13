from app.auth.service import create_access_token
from app.database import db
from app.services.user_service import (
    create_user,
    encrypt_legacy_sensitive_settings,
    get_smtp_settings,
    save_smtp_settings,
)


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_demo_account_is_read_only(client):
    demo_token = client.get("/api/auth/demo").json()["access_token"]

    response = client.post(
        "/api/editor/travels",
        headers=_auth(demo_token),
        json={"name": "Nie powinno powstać"},
    )

    assert response.status_code == 403


def test_users_cannot_read_each_others_travels(client, admin_token):
    created = client.post(
        "/api/editor/travels",
        headers=_auth(admin_token),
        json={"name": "Prywatna podróż"},
    )
    travel_id = created.json()["id"]
    other = create_user(
        username="isolated_user",
        email="isolated@example.com",
        password="secure-test-password",
        is_active=True,
        is_approved=True,
    )
    other_token = create_access_token(other)

    response = client.get(f"/api/travels/{travel_id}", headers=_auth(other_token))

    assert response.status_code == 404


def test_smtp_password_is_encrypted_at_rest(client):
    save_smtp_settings({"smtp_password": "very-secret-password"})

    with db() as conn:
        stored = conn.execute(
            "SELECT value FROM app_settings WHERE key='smtp_password'"
        ).fetchone()["value"]

    assert stored.startswith("enc:v1:")
    assert "very-secret-password" not in stored
    assert get_smtp_settings()["smtp_password"] == "very-secret-password"


def test_plaintext_legacy_secret_is_migrated(client):
    with db() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)",
            ("smtp_password", "legacy-plaintext"),
        )

    encrypt_legacy_sensitive_settings()

    with db() as conn:
        stored = conn.execute(
            "SELECT value FROM app_settings WHERE key='smtp_password'"
        ).fetchone()["value"]
    assert stored.startswith("enc:v1:")
    assert "legacy-plaintext" not in stored
