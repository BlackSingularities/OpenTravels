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
    """Rejestruje pierwszego użytkownika (staje się adminem) i zwraca token."""
    r = client.post("/api/auth/register", json={
        "username": "admin_test",
        "email": "admin@test.com",
        "password": "testpass123",
    })
    assert r.status_code == 200, f"Rejestracja admina nie powiodła się: {r.text}"
    return r.json()["access_token"]
