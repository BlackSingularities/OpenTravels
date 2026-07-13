import hashlib
import hmac
import time
from urllib.parse import parse_qs, urlencode, urlsplit, urlunsplit

from ..config import settings


MEDIA_PREFIXES = ("/api/images/", "/api/models3d/", "/api/gpx/", "/api/tickets/")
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
    expires = int(time.time()) + ttl_seconds
    query = parse_qs(parts.query, keep_blank_values=True)
    query["expires"] = [str(expires)]
    query["sig"] = [_signature(parts.path, expires)]
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query, doseq=True), parts.fragment))


def verify_media_signature(path: str, expires_raw: str | None, signature: str | None) -> bool:
    try:
        expires = int(expires_raw or "0")
    except ValueError:
        return False
    if expires < int(time.time()) or not signature:
        return False
    return hmac.compare_digest(signature, _signature(path, expires))
