from urllib.parse import parse_qs, urlsplit

from app.services.media_security import (
    sign_media_url,
    strip_media_signature,
    strip_media_signatures_deep,
    verify_media_signature,
)
from app.services.data_service import _rewrite_photo, _rewrite_travel


def test_signed_media_url_is_accepted():
    signed = sign_media_url("/api/images/uploads/7/photos/example.jpg", ttl_seconds=60)
    parts = urlsplit(signed)
    query = parse_qs(parts.query)

    assert verify_media_signature(parts.path, query["expires"][0], query["sig"][0])


def test_tampered_media_path_is_rejected():
    signed = sign_media_url("/api/images/uploads/7/photos/example.jpg", ttl_seconds=60)
    parts = urlsplit(signed)
    query = parse_qs(parts.query)

    assert not verify_media_signature(
        "/api/images/uploads/8/photos/example.jpg",
        query["expires"][0],
        query["sig"][0],
    )


def test_non_media_url_is_not_modified():
    assert sign_media_url("https://example.com/page") == "https://example.com/page"


PATH = "/api/images/uploads/7/photos/example.jpg"


def test_strip_returns_canonical_path():
    assert strip_media_signature(sign_media_url(PATH)) == PATH


def test_strip_keeps_unrelated_query_params():
    assert strip_media_signature(f"{PATH}?v=2&expires=1&sig=abc") == f"{PATH}?v=2"


def test_strip_is_a_noop_for_unsigned_and_foreign_urls():
    assert strip_media_signature(PATH) == PATH
    assert strip_media_signature("https://example.com/x?sig=abc") == "https://example.com/x?sig=abc"
    assert strip_media_signature(None) is None


def test_deep_strip_walks_nested_structures():
    signed = sign_media_url(PATH)
    blob = {
        "imagePath": signed,
        "accommodation": [{"photos": [signed], "attachments": [signed], "name": "Hotel"}],
        "count": 3,
    }

    cleaned = strip_media_signatures_deep(blob)

    assert cleaned["imagePath"] == PATH
    assert cleaned["accommodation"][0]["photos"] == [PATH]
    assert cleaned["accommodation"][0]["attachments"] == [PATH]
    assert cleaned["accommodation"][0]["name"] == "Hotel"
    assert cleaned["count"] == 3


def _assert_fresh_signed_url(value: str, expected_path: str) -> None:
    parts = urlsplit(value)
    query = parse_qs(parts.query)

    assert parts.path == expected_path
    assert verify_media_signature(parts.path, query["expires"][0], query["sig"][0])


def test_travel_level_attachments_receive_fresh_access_signature():
    attachment = "/api/images/uploads/7/attachments/boarding-pass.jpg"
    rewritten = _rewrite_travel({
        "id": "trip-1",
        "attachments": [f"{attachment}?expires=1&sig=expired"],
        "accommodation": [],
    })

    _assert_fresh_signed_url(rewritten["attachments"][0], attachment)


def test_photo_attachments_receive_fresh_access_signature():
    attachment = "/api/images/uploads/7/attachments/receipt.png"
    rewritten = _rewrite_photo({
        "id": "photo-1",
        "attachments": [attachment],
    })

    _assert_fresh_signed_url(rewritten["attachments"][0], attachment)


def test_signed_url_is_stable_within_its_window(monkeypatch):
    # the browser caches by the full URL: two reads a moment apart must agree,
    # and the signature must still be valid for at least the TTL
    from app.services import media_security
    monkeypatch.setattr(media_security.time, "time", lambda: 1_000_000.0)
    first = sign_media_url(PATH)
    monkeypatch.setattr(media_security.time, "time", lambda: 1_000_030.0)
    assert sign_media_url(PATH) == first
    expires = int(parse_qs(urlsplit(first).query)["expires"][0])
    assert expires - 1_000_030 >= media_security.DEFAULT_TTL_SECONDS
    assert expires - 1_000_000 <= 2 * media_security.DEFAULT_TTL_SECONDS
