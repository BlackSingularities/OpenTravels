import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.config import Settings
from app.frontend import BasePathMiddleware, mount_frontend
from app.secret_key import load_or_create


def _client(tmp_path, base):
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text('<script src="/__BASE_PATH__/assets/a-1.js"></script>', encoding="utf-8")
    (dist / "assets" / "a-1.js").write_text('const b="/__BASE_PATH__/"', encoding="utf-8")
    (tmp_path / "secret.txt").write_text("secret", encoding="utf-8")
    app = FastAPI()

    @app.get("/api/ping")
    def ping():
        return {"ok": True}

    app.add_middleware(BasePathMiddleware, base_path=base)
    assert mount_frontend(app, dist, tmp_path / "web", base)
    return TestClient(app)


@pytest.mark.parametrize("base", ["/", "/travels/"])
def test_base_path_is_filled_in_and_routes_work_with_and_without_prefix(tmp_path, base):
    client = _client(tmp_path, base)
    for prefix in {"/", base}:
        shell = client.get(f"{prefix}travel/abc")
        assert f'src="{base}assets/a-1.js"' in shell.text
        assert "no-store" in shell.headers["cache-control"]
        script = client.get(f"{prefix}assets/a-1.js")
        assert script.text == f'const b="{base}"'
        assert "immutable" in script.headers["cache-control"]
        assert client.get(f"{prefix}api/ping").json() == {"ok": True}


def test_missing_files_and_api_routes_are_404(tmp_path):
    client = _client(tmp_path, "/")
    assert client.get("/api/nope").status_code == 404
    assert client.get("/assets/old-chunk.js").status_code == 404


def test_cannot_leave_the_bundle(tmp_path):
    client = _client(tmp_path, "/")
    for path in ("/..%2fsecret.txt", "/%2e%2e/secret.txt", "/assets/..%2f..%2fsecret.txt"):
        assert "secret" not in client.get(path).text


@pytest.mark.parametrize("raw,expected", [("", "/"), ("/", "/"), ("travels", "/travels/"), ("/a/b/", "/a/b/")])
def test_base_path_is_normalised(raw, expected):
    assert Settings(base_path=raw).base_path == expected


def test_secret_key_is_generated_once(tmp_path):
    path = tmp_path / "data" / "secret.key"
    first = load_or_create(path)
    assert len(first) == 64 and load_or_create(path) == first
    path.write_text("short", encoding="utf-8")
    with pytest.raises(RuntimeError):
        load_or_create(path)
