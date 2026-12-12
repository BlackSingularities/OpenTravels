"""Reading tagged mail: what is fetched, what is refused, and that nothing is analysed twice."""
import asyncio
import io
import json
import zipfile
from email.message import EmailMessage

import pytest

from app.database import db
from app.services import ai_editor_service, mailbox_service as mailbox, pool_service

UID = 1
BODY = {"provider": "gmail", "username": "ja@gmail.com", "password": "sekret", "senders": ["Ja@Gmail.com"], "tag": "[podroz]"}


class FakeImap:
    """Answers like a server and records what it was asked to do."""
    def __init__(self, *messages):
        self.messages, self.calls = list(messages), []

    def login(self, user, password):
        if password != "sekret":
            raise mailbox.imaplib.IMAP4.error("AUTHENTICATIONFAILED")

    def select(self, folder, readonly):
        assert readonly is True
        return "OK", [b"1"]

    def logout(self):
        pass

    def uid(self, command, *args):
        self.calls.append((command, *args))
        if command == "SEARCH":
            return "OK", [b" ".join(str(n + 1).encode() for n in range(len(self.messages)))]
        assert "BODY.PEEK" in args[1]
        raw = self.messages[int(args[0]) - 1].as_bytes()
        content = raw.split(b"\n\n", 1)[0] if "HEADER" in args[1] else raw
        return "OK", [(f"1 (RFC822.SIZE {len(raw)} BODY[]".encode(), content), b")"]


def mail(subject="Fwd: Bilet [podroz]", sender="Ja <ja@gmail.com>", key="<1@x>", text="Lot LO1 dnia 1 maja", **headers):
    m = EmailMessage()
    m["Subject"], m["From"], m["Message-ID"], m["Date"] = subject, sender, key, "Mon, 02 Mar 2026 10:00:00 +0100"
    for name, value in headers.items():
        m[name.replace("_", "-")] = value
    m.set_content(text)
    return m


@pytest.fixture
def box(client, admin_token, monkeypatch):
    fake = FakeImap()
    monkeypatch.setattr(mailbox.imaplib, "IMAP4_SSL", lambda *a, **k: fake)
    headers = {"Authorization": f"Bearer {admin_token}"}
    fake.http = lambda method, path="", **kw: client.request(method, "/api/mailbox" + path, headers=headers, **kw)
    assert fake.http("PUT", json=BODY).status_code == 200
    prompts = []

    async def draft(user_id, mode, travel_id, prompt, policy, files, purposes=None, incoming=None):
        prompts.append((prompt, files, incoming))
        return {"travelId": None, "summary": "Bilet", "warnings": [], "attachments": [], "changes": [
            {"id": "1", "section": "travel", "action": "create", "title": "T", "data": {"name": "T"}},
            {"id": "2", "section": "photo", "action": "create", "title": "F", "data": {}}]}

    monkeypatch.setattr(ai_editor_service, "create_ai_draft", draft)
    fake.prompts = prompts
    yield fake
    with db() as conn:
        for table in ("mailboxes", "mail_messages", "change_items", "change_sources"):
            conn.execute(f"DELETE FROM {table}")


def check():
    asyncio.run(mailbox.check(UID))
    return mailbox.view(UID)


def test_message_becomes_proposals_once(box):
    box.messages = [mail(), mail("Re: zwykły mail", key="<2@x>")]
    view = check()
    assert [(m["status"], m["items"], m["note"]) for m in view["messages"]] == [("done", 1, "Bilet")]
    assert view["error"] == "" and view["checkedAt"]
    prompt, _, incoming = box.prompts[0]
    assert "Lot LO1" in prompt and "pendingChanges" in incoming["context"]
    source = pool_service.overview(UID)["pools"][0]["sources"][0]
    assert (source["kind"], source["sender"]) == ("mail", "ja@gmail.com")
    check()
    assert len(box.prompts) == 1
    assert {c[0] for c in box.calls} == {"SEARCH", "FETCH"}


def test_stranger_and_forged_sender_never_reach_the_model(box):
    box.messages = [
        mail(sender="obcy@gmail.com"),
        mail(key="<2@x>", Authentication_Results="mx.google.com; dkim=pass; dmarc=fail header.from=gmail.com"),
    ]
    assert {m["status"] for m in check()["messages"]} == {"ignored"}
    assert box.prompts == []


def test_failure_is_retried_three_times_then_by_hand(box, monkeypatch):
    calls = []

    async def broken(*a, **k):
        calls.append(1)
        raise ValueError("brak środków")

    monkeypatch.setattr(ai_editor_service, "create_ai_draft", broken)
    box.messages = [mail()]
    for _ in range(5):
        view = check()
    assert len(calls) == 3
    assert (view["messages"][0]["status"], view["messages"][0]["note"]) == ("failed", "brak środków")
    mailbox.retry(UID, view["messages"][0]["id"])
    check()
    assert len(calls) == 4


def test_html_and_attachments(box):
    m = mail(text="Otwórz w przeglądarce")
    m.add_alternative("<style>p{}</style><table><tr><td>Hotel</td><td>Avenida</td></tr></table>" + "<p>Adres długi</p>" * 20, subtype="html")
    m.add_attachment(b"%PDF", maintype="application", subtype="pdf", filename="bilet.pdf")
    m.add_attachment(b"GIF", maintype="image", subtype="gif", filename="logo.gif", disposition="inline")
    m.add_attachment(b"MZ", maintype="application", subtype="octet-stream", filename="virus.exe")
    forwarded = mail("oryginał", key="<9@x>", text="z przekazanej")
    forwarded.add_attachment(b"BEGIN:VCALENDAR", maintype="text", subtype="calendar", filename="lot.ics")
    m.add_attachment(forwarded)
    box.messages = [m]
    check()
    prompt, files, _ = box.prompts[0]
    assert "| Hotel | Avenida" in prompt and "p{}" not in prompt
    assert [f.filename for f in files] == ["bilet.pdf", "lot.ics"]


def test_settings_keep_the_secret(box):
    shown = box.http("GET").json()
    assert "sekret" not in json.dumps(shown) and shown["mailbox"]["connected"] is True
    with db() as conn:
        assert "sekret" not in conn.execute("SELECT data FROM mailboxes").fetchone()[0]
    assert box.http("PUT", json={**BODY, "password": "", "days": 60}).json()["mailbox"]["days"] == 60
    # The stored password must not be sent to another server or account.
    for other in ({"provider": "other", "host": "zly.example.com"}, {"username": "inny@gmail.com"}):
        assert box.http("PUT", json={**BODY, "password": "", **other}).status_code == 400
    assert box.http("PUT", json={**BODY, "password": "zle"}).status_code == 400
    assert box.http("PUT", json={**BODY, "tag": "podróż"}).status_code == 400
    assert box.http("DELETE").status_code == 200
    assert box.http("GET").json()["mailbox"] is None


def test_strangers_cannot_probe_the_home_network():
    with pytest.raises(mailbox.MailboxError):
        mailbox._check_host("127.0.0.1", trusted=False)
    mailbox._check_host("127.0.0.1", trusted=True)


def test_outlook_device_code(box, monkeypatch):
    answers = [{"device_code": "d", "user_code": "ABC", "verification_uri": "https://microsoft.com/devicelogin"},
               {"error": "authorization_pending"}, {"refresh_token": "odswiezanie"}, {"access_token": "dostep"}]
    monkeypatch.setattr(mailbox, "_ms", lambda path, **f: answers.pop(0))
    sent = []
    box.authenticate = lambda kind, make: sent.append((kind, make(b"")))
    assert box.http("PUT", json={**BODY, "provider": "outlook", "username": "ja@outlook.com", "password": ""}).json()["mailbox"]["connected"] is False
    assert box.http("POST", "/outlook/start", json={"clientId": "0" * 8 + "-0000-0000-0000-" + "0" * 12}).json()["code"] == "ABC"
    assert box.http("POST", "/outlook/finish").json() == {"connected": False}
    assert box.http("POST", "/outlook/finish").json() == {"connected": True}
    check()
    assert sent == [("XOAUTH2", b"user=ja@outlook.com\x01auth=Bearer dostep\x01\x01")]


def test_calendar_and_wallet_pass_are_readable():
    packed = io.BytesIO()
    with zipfile.ZipFile(packed, "w") as z:
        z.writestr("pass.json", '{"boardingPass": "LO1"}')
    part = ai_editor_service._file_to_content_part("a.pkpass", "application/vnd.apple.pkpass", packed.getvalue())
    assert part["type"] == "text" and "LO1" in part["text"]
    assert ai_editor_service._file_to_content_part("a.ics", "text/calendar", b"BEGIN")["type"] == "text"
    assert ai_editor_service._file_to_content_part("a.pdf", "application/pdf", b"%PDF")["type"] == "file"
