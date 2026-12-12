"""Checking for new versions and handing the update over to the helper."""
import hashlib
import io
import json
import time
from urllib import error

import pytest

from app.services import update_service as svc


@pytest.fixture
def h(admin_token):
    return {"Authorization": f"Bearer {admin_token}"}


@pytest.fixture
def feed(tmp_path, monkeypatch):
    """Answers of the outside world by address; an unknown one is 404."""
    answers: dict = {}
    monkeypatch.setattr(svc, "_folder", lambda: tmp_path / "data" / "update")
    monkeypatch.setattr(svc, "android_folder", lambda: tmp_path / "data" / "app")
    monkeypatch.setattr(svc, "VERSION", "1.2.0")

    def get(url):
        if url not in answers:
            raise error.HTTPError(url, 404, "", {}, None)
        value = answers[url]
        return io.BytesIO(value if isinstance(value, bytes) else json.dumps(value).encode())

    monkeypatch.setattr(svc, "_get", get)
    return answers


def _release(tag, body="", **extra):
    return {"tag_name": tag, "body": body, "published_at": "2027-01-02T03:04:05Z", **extra}


def test_newer_releases_with_notes_in_both_languages(client, h, feed):
    feed[svc.SERVER_FEED] = [
        _release("v1.10.0", "### English\n- New\n\n### Polski\n- Nowe"), _release("v1.3.0", "x"), _release("v1.2.0"),
        _release("v2.0.0", prerelease=True), _release("android-5"),
    ]
    state = client.post("/api/admin/update/check", headers=h).json()
    assert [r["version"] for r in state["newer"]] == ["1.10.0", "1.3.0"]
    assert state["newer"][0]["notes"] == {"pl": "- Nowe", "en": "- New"} and state["error"] == ""


def test_no_release_is_fine_and_a_failure_keeps_the_old_list(client, h, feed, monkeypatch):
    assert client.post("/api/admin/update/check", headers=h).json()["error"] == ""
    feed[svc.SERVER_FEED] = [_release("v1.3.0")]
    client.post("/api/admin/update/check", headers=h)
    feed[svc.SERVER_FEED] = b"<html>"
    state = client.post("/api/admin/update/check", headers=h).json()
    assert state["error"] and len(state["newer"]) == 1


def test_update_needs_the_helper_and_a_known_version(client, h, feed, tmp_path):
    feed[svc.SERVER_FEED] = [_release("v1.3.0")]
    client.post("/api/admin/update/check", headers=h)
    assert client.post("/api/admin/update", headers=h, json={"version": "1.3.0"}).status_code == 400
    box = tmp_path / "data" / "update"
    (box / "alive").touch()
    assert client.post("/api/admin/update", headers=h, json={"version": "9.9.9; rm -rf /"}).status_code == 400
    state = client.post("/api/admin/update", headers=h, json={"version": "1.3.0"}).json()
    assert state["job"]["step"] == "waiting" and (box / "request").read_text() == "1.3.0"
    assert client.post("/api/admin/update", headers=h, json={"version": "1.3.0"}).status_code == 400
    assert client.post("/api/admin/update", json={"version": "1.3.0"}).status_code == 401


def _android(feed, code, apk=b"PK-apk", sha=None, server="1.0.0"):
    host = "https://redzikowski.com/f/"
    feed[svc.ANDROID_FEED] = {"assets": [{"name": "version.json", "browser_download_url": host + "v"}, {"name": "a.apk", "browser_download_url": host + "a"}]}
    feed[host + "v"] = {"versionCode": code, "versionName": "1.0." + str(code), "minServer": server, "sha256": sha or hashlib.sha256(apk).hexdigest()}
    feed[host + "a"] = apk


def test_the_phone_app_is_fetched_once_and_checked(client, h, feed, tmp_path, monkeypatch):
    monkeypatch.setenv("APP_RELEASE_DIR", str(tmp_path / "none"))
    _android(feed, 5)
    client.post("/api/admin/update/check", headers=h)
    latest = client.get("/api/app/latest", headers=h).json()
    assert latest["versionCode"] == 5 and len(latest["sha256"]) == 64
    assert client.get("/api/app/download", headers=h).content == b"PK-apk"

    _android(feed, 6, b"podmieniony", sha="0" * 64)
    client.post("/api/admin/update/check", headers=h)
    _android(feed, 7, b"za nowy", server="1.3.0")
    client.post("/api/admin/update/check", headers=h)
    assert client.get("/api/app/latest", headers=h).json()["versionCode"] == 5
    assert client.get("/api/app/download", headers=h).content == b"PK-apk"


def test_files_from_another_host_are_not_taken(client, h, feed, tmp_path):
    _android(feed, 5)
    feed[svc.ANDROID_FEED]["assets"][1]["browser_download_url"] = "https://example.com/a"
    svc.check_android()
    assert not (tmp_path / "data" / "app" / "travels.apk").exists()


def test_helper_is_gone_after_a_while(feed, tmp_path, monkeypatch):
    (tmp_path / "data" / "update").mkdir(parents=True)
    (tmp_path / "data" / "update" / "alive").touch()
    assert svc.helper_ready()
    now = time.time()
    monkeypatch.setattr(svc.time, "time", lambda: now + 60)
    assert not svc.helper_ready()
