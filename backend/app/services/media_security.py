import hashlib
import hmac
import time
from urllib.parse import parse_qs, urlencode, urlsplit, urlunsplit

from ..config import settings


MEDIA_PREFIXES = ("/api/images/", "/api/models3d/", "/api/gpx/", "/api/tickets/", "/api/library/media/")
DEFAULT_TTL_SECONDS = 60 * 60


def is_media_path(path: str) -> bool:
    return any(path.startswith(prefix) for prefix in MEDIA_PREFIXES)


def _signature(path: str, expires: int) -> str:
    payload = f"{path}\n{expires}".encode("utf-8")
    return hmac.new(settings.jwt_secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()


def sign_media_url(raw_url: str | None, ttl_seconds: int = DEFAULT_TTL_SECONDS) -> str | None:
    if not raw_url:
        return raw_url
    parts = urlsplit(str(raw_url))
    if not is_media_path(parts.path):
        return raw_url
    # Rounded up to a whole window, so every read within it mints the same
    # URL and the browser's cache (keyed by the full URL) actually hits; a URL
    # stays valid for at least `ttl_seconds` and at most twice that.
    window = max(60, ttl_seconds)
    expires = ((int(time.time()) + ttl_seconds) // window + 1) * window
    query = parse_qs(parts.query, keep_blank_values=True)
    query["expires"] = [str(expires)]
    query["sig"] = [_signature(parts.path, expires)]
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query, doseq=True), parts.fragment))


def strip_media_signature(raw_url: str | None) -> str | None:
    """Drop the ``expires``/``sig`` pair from a media URL, keeping the rest intact.

    Signatures are short-lived (``DEFAULT_TTL_SECONDS``) and are minted fresh on
    every read, so they must never be persisted — a stored signature goes stale
    within the hour and the media middleware then answers 403 forever. Any other
    query parameters are preserved.
    """
    if not raw_url or not isinstance(raw_url, str):
        return raw_url
    if "expires=" not in raw_url and "sig=" not in raw_url:
        return raw_url
    parts = urlsplit(raw_url)
    if not is_media_path(parts.path):
        return raw_url
    query = {k: v for k, v in parse_qs(parts.query, keep_blank_values=True).items() if k not in ("expires", "sig")}
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query, doseq=True), parts.fragment))


def strip_media_signatures_deep(value):
    """Recursively strip media signatures from every string inside a JSON-ish value.

    Applied on the write path so that no signed URL can be round-tripped back
    into the database by a form that spreads a GET response into its payload.
    """
    if isinstance(value, str):
        return strip_media_signature(value)
    if isinstance(value, dict):
        return {k: strip_media_signatures_deep(v) for k, v in value.items()}
    if isinstance(value, list):
        return [strip_media_signatures_deep(v) for v in value]
    return value


def verify_media_signature(path: str, expires_raw: str | None, signature: str | None) -> bool:
    try:
        expires = int(expires_raw or "0")
    except ValueError:
        return False
    if expires < int(time.time()) or not signature:
        return False
    return hmac.compare_digest(signature, _signature(path, expires))
