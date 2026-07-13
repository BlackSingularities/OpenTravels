from urllib.parse import parse_qs, urlsplit

from app.services.media_security import sign_media_url, verify_media_signature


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
