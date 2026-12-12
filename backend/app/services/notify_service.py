"""Notification channels: e-mail, ntfy, Gotify and a plain webhook."""
import json
import re
import secrets
from html import escape
from urllib import error, request
from urllib.parse import quote, urlsplit

from ..i18n import t
from . import email_service
from .outbound import check_url, http

TYPES = ("ntfy", "gotify", "webhook")


class ChannelError(ValueError):
    """The message is for the user."""


def _check(url: str, trusted: bool) -> None:
    try:
        check_url(url, trusted)
    except ValueError as exc:
        raise ChannelError(str(exc))


def clean_target(raw: dict, trusted: bool) -> dict:
    if raw.get("type") not in TYPES:
        raise ChannelError("Nieznany rodzaj powiadomień")
    url = str(raw.get("url") or "").strip().rstrip("/")
    _check(url, trusted)
    if raw["type"] == "ntfy" and not urlsplit(url).path.strip("/"):
        raise ChannelError("Adres ntfy musi zawierać nazwę tematu, np. https://ntfy.sh/moj-temat")
    given = str(raw.get("id") or "")
    return {"id": given if re.fullmatch(r"p[0-9a-f]{8}", given) else "p" + secrets.token_hex(4),
            "type": raw["type"], "url": url, "on": bool(raw.get("on", True)), "trusted": trusted}


def _post(channel: dict, url: str, body: bytes, headers: dict) -> None:
    _check(url, channel.get("trusted", False))
    with http.open(request.Request(url, data=body, headers={"User-Agent": "OpenTravels", **headers}, method="POST"), timeout=15):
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
