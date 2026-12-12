import json

import pytest


@pytest.fixture
def headers(admin_token):
    return {"Authorization": f"Bearer {admin_token}"}


def test_latest_404_without_release(client, headers, tmp_path, monkeypatch):
    monkeypatch.setenv("APP_RELEASE_DIR", str(tmp_path))
    assert client.get("/api/app/latest", headers=headers).status_code == 404
    assert client.get("/api/app/download", headers=headers).status_code == 404


def test_latest_and_download(client, headers, tmp_path, monkeypatch):
    monkeypatch.setenv("APP_RELEASE_DIR", str(tmp_path))
    (tmp_path / "travels.apk").write_bytes(b"PK\x03\x04fake")
    (tmp_path / "version.json").write_text(json.dumps({"versionCode": 7, "versionName": "0.2.7"}), encoding="utf-8")

    r = client.get("/api/app/latest", headers=headers)
    assert r.status_code == 200
    body = r.json()
    assert body["versionCode"] == 7
    assert body["versionName"] == "0.2.7"
    assert body["sizeBytes"] == 8
    assert body["url"] == "/api/app/download"

    d = client.get("/api/app/download", headers=headers)
    assert d.status_code == 200
    assert d.content == b"PK\x03\x04fake"
    assert d.headers["content-type"] == "application/vnd.android.package-archive"


def test_download_needs_a_user_or_a_pairing_code(client, headers, tmp_path, monkeypatch):
    monkeypatch.setenv("APP_RELEASE_DIR", str(tmp_path))
    assert client.get("/api/app/download").status_code == 401
    code = client.post("/api/devices/code", headers=headers).json()["code"]
    assert client.get("/api/app/latest", params={"code": code}).status_code == 404
