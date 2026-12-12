"""Calls to addresses typed in by a user."""
import socket
from ipaddress import ip_address
from urllib import request
from urllib.parse import urlsplit


class _NoRedirect(request.HTTPRedirectHandler):
    """A redirect could lead into the home network or carry the token elsewhere."""

    def redirect_request(self, *args):
        return None


http = request.build_opener(_NoRedirect)


def check_url(url: str, trusted: bool) -> None:
    """ValueError for the user. An account that is not trusted reaches only public addresses."""
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ValueError("Adres musi zaczynać się od http:// albo https://")
    if trusted:
        return
    try:
        found = {a[4][0].split("%")[0] for a in socket.getaddrinfo(parts.hostname, None)}
    except OSError:
        raise ValueError("Nie ma takiego adresu")
    if not all(ip_address(a).is_global for a in found):
        raise ValueError("Ten adres jest niedozwolony")
