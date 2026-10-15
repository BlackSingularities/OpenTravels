import io
from urllib.parse import urlsplit

import pytest
from fastapi.testclient import TestClient
from PIL import Image, features

from app.config import settings

pytestmark = pytest.mark.skipif(not features.check("avif"), reason="Pillow built without AVIF support")


def _avif_bytes() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (40, 30), (200, 120, 40)).save(buf, "AVIF")
    return buf.getvalue()


def _stored_file(url: str):
    path = urlsplit(url).path
    assert path.startswith("/api/images/")
    return settings.images_path / path[len("/api/images/"):]


def _assert_jpeg(url: str) -> None:
    assert urlsplit(url).path.endswith(".jpg")
    with Image.open(_stored_file(url)) as img:
        assert img.format == "JPEG"
        assert img.size == (40, 30)


@pytest.mark.parametrize(("filename", "content_type"), [
    ("photo.avif", "image/avif"),
    ("photo.avif", "application/octet-stream"),
    # Web downloads often keep a misleading extension — detected by signature.
    ("photo.jpg", "image/jpeg"),
])
def test_avif_image_upload_is_converted_to_jpeg(client: TestClient, admin_token: str, filename, content_type):
    r = client.post(
        "/api/editor/images/upload",
        files={"file": (filename, _avif_bytes(), content_type)},
        data={"travel_id": "avif-test", "subfolder": "accommodation"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert r.status_code == 200, r.text
    _assert_jpeg(r.json()["url"])


def test_avif_attachment_is_converted_to_jpeg(client: TestClient, admin_token: str):
    r = client.post(
        "/api/editor/documents/upload",
        files={"file": ("receipt.avif", _avif_bytes(), "image/avif")},
        data={"travel_id": "avif-test", "subfolder": "attachments"},
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert r.status_code == 200, r.text
    _assert_jpeg(r.json()["url"])
