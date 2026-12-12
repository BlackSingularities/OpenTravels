import os
import secrets
import tempfile
import pytest

# Must be set before importing app — pydantic_settings reads env at instantiation
os.environ["JWT_SECRET"] = secrets.token_hex(32)
os.environ["DATA_PATH"] = tempfile.mkdtemp()
os.environ["CORS_ORIGINS"] = '["http://testserver"]'

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def client() -> TestClient:
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="session")
def admin_token(client: TestClient) -> str:
    """Przechodzi kreator: pierwsze konto zostaje administratorem."""
    r = client.post("/api/setup", json={
        "username": "admin_test", "email": "admin@test.com", "password": "testpass123",
        "mode": "independent", "access": "lan", "baseUrl": "http://testserver",
    })
    assert r.status_code == 200, f"Kreator nie powiódł się: {r.text}"
    token = r.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    # Every module active: an AI provider that is configured but never reached
    # and a mail server that refuses the connection at once.
    client.put("/api/settings/modules", headers=headers, json={"ai": True, "mail": True, "inbox": True})
    client.put("/api/settings/ai", headers=headers, json={"ai_openrouter_api_key": "test-key", "ai_openrouter_model": "test/model"})
    client.put("/api/settings/smtp", headers=headers, json={"smtp_host": "127.0.0.1", "smtp_port": 9, "smtp_user": "test"})
    client.post("/api/setup/complete", headers=headers)
    return token
