"""Notification channels: e-mail, ntfy, Gotify and a plain webhook."""
import json
import re
import secrets
import socket
from html import escape
from ipaddress import ip_address
from urllib import error, request
from urllib.parse import quote, urlsplit

from ..i18n import t
from . import email_service

TYPES = ("ntfy", "gotify", "webhook")


class ChannelError(ValueError):
    """The message is for the user."""


class _NoRedirect(request.HTTPRedirectHandler):
    """A redirect could lead into the home network or carry the token elsewhere."""

    def redirect_request(self, *args):
        return None


_http = request.build_opener(_NoRedirect)


def _check_address(url: str, trusted: bool) -> None:
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ChannelError("Adres powiadomień musi zaczynać się od http:// albo https://")
    if trusted:
        return
    try:
        found = {a[4][0].split("%")[0] for a in socket.getaddrinfo(parts.hostname, None)}
    except OSError:
        raise ChannelError("Nie ma takiego adresu powiadomień")
    if not all(ip_address(a).is_global for a in found):
        raise ChannelError("Ten adres powiadomień jest niedozwolony")


def clean_target(raw: dict, trusted: bool) -> dict:
    if raw.get("type") not in TYPES:
        raise ChannelError("Nieznany rodzaj powiadomień")
    url = str(raw.get("url") or "").strip().rstrip("/")
    _check_address(url, trusted)
    if raw["type"] == "ntfy" and not urlsplit(url).path.strip("/"):
        raise ChannelError("Adres ntfy musi zawierać nazwę tematu, np. https://ntfy.sh/moj-temat")
    given = str(raw.get("id") or "")
    return {"id": given if re.fullmatch(r"p[0-9a-f]{8}", given) else "p" + secrets.token_hex(4),
            "type": raw["type"], "url": url, "on": bool(raw.get("on", True)), "trusted": trusted}


def _post(channel: dict, url: str, body: bytes, headers: dict) -> None:
    _check_address(url, channel.get("trusted", False))
    with _http.open(request.Request(url, data=body, headers={"User-Agent": "OpenTravels", **headers}, method="POST"), timeout=15):
        pass


def _send_push(channel: dict, m: dict) -> None:
    token = channel["token"]
    if channel["type"] == "ntfy":
        url = f"{channel['url']}?title={quote(m['title'])}&click={quote(m['url'], safe='')}"
        _post(channel, url, m["text"].encode(), {"Authorization": f"Bearer {token}"} if token else {})
    elif channel["type"] == "gotify":
        body = {"title": m["title"], "message": m["text"], "priority": 5, "extras": {"client::notification": {"click": {"url": m["url"]}}}}
        _post(channel, channel["url"] + "/message", json.dumps(body).encode(), {"Content-Type": "application/json", "X-Gotify-Key": token})
    else:
        headers = {"Content-Type": "application/json", **({"Authorization": f"Bearer {token}"} if token else {})}
        _post(channel, channel["url"], json.dumps(m).encode(), headers)


def _send_email(channel: dict, messages: list[dict]) -> str | None:
    rows = "".join(f"<p><strong>{escape(m['title'])}</strong><br>{escape(m['text'])}</p>" for m in messages)
    subject = messages[0]["title"] if len(messages) == 1 else t("Przypomnienia o podróży")
    return email_service.send(channel["to"], subject, t("Cześć, {name}!", name=escape(channel["name"])), rows,
                              t("Otwórz przypomnienia"), messages[0]["url"])


def send(channel: dict, messages: list[dict]) -> str | None:
    """None when delivered, otherwise what went wrong."""
    try:
        if channel["type"] == "email":
            return _send_email(channel, messages)
        for m in messages:
            _send_push(channel, m)
        return None
    except error.HTTPError as exc:
        return f"Serwer powiadomień odpowiedział błędem {exc.code}"
    except ChannelError as exc:
        return str(exc)
    except (OSError, ValueError):
        return "Nie udało się połączyć z serwerem powiadomień"
