"""Reminders: what has to be done before and during a trip, and when to say it.

Nothing is planned in advance. ``compute`` derives the whole list from bookings,
plans and documents on every look, so a changed flight time moves its reminder
by itself. Only the person's decisions and what has already been sent are stored
(``reminder_states``), under an id that stays the same for the same booking.

``sig`` describes what a reminder is about (its time, or the nights without a
bed). A decision or a sent notice counts as long as nothing new is in ``sig``.
"""
import asyncio
import json
import logging
import time
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
from typing import Iterable, Optional
from zoneinfo import ZoneInfo, available_timezones

from .. import instance, modules
from ..database import db
from ..i18n import t
from . import notify_service
from .canonical import effective_checkin, effective_checkout
from .user_service import _decrypt_setting, _encrypt_setting, get_effective_user_id, get_user_by_id
from ..instance import main_currency

logger = logging.getLogger(__name__)

# kind → hours of notice before the moment it concerns
KINDS = {"checkin": 0, "departure": 24, "stay": 24, "lodging": 14 * 24, "ticket": 14 * 24,
         "payment": 3 * 24, "cancellation": 2 * 24, "document": 60 * 24}
MAX_LEAD = 365 * 24
STATUSES = ("open", "done", "dismissed", "snoozed")
# How long a reminder about an unpaid bill or an unbought ticket stays after the date.
OVERDUE = timedelta(days=14)

# Hours before departure when online check-in opens. Airlines change this, so
# everyone can correct it in the settings; the rest use DEFAULT_CHECKIN.
DEFAULT_CHECKIN = 24
CHECKIN_HOURS = {
    "LO": 36, "FR": 24, "W6": 24, "W4": 24, "W9": 24, "LH": 30, "LX": 30, "OS": 30, "SN": 30, "EW": 72,
    "KL": 30, "AF": 30, "BA": 24, "IB": 24, "VY": 24, "SK": 22, "DY": 24, "D8": 24, "AY": 36, "U2": 720, "EC": 720,
    "TK": 24, "PC": 48, "EK": 48, "QR": 48, "EY": 30, "UA": 24, "AA": 24, "DL": 24, "AC": 24, "TP": 36,
}

DEFAULT_PREFS = {
    "kinds": {k: {"on": True, "lead": lead} for k, lead in KINDS.items()},
    "checkin": {},
    "quiet": {"on": True, "from": "22:00", "to": "07:00"},
    "timezone": "",
    "email": False,
    "phone": True,
    "push": [],
}


class ReminderError(ValueError):
    """The message is for the user."""


@dataclass
class Reminder:
    id: str
    kind: str
    title: str
    text: str
    sig: list[str]
    at: datetime        # the moment it concerns
    fire: datetime      # when to say it
    until: datetime     # after that it disappears
    travel_id: Optional[str] = None
    travel: str = ""
    link: str = ""
    status: str = "open"
    snoozed_until: Optional[str] = None
    sent: dict = field(default_factory=dict)


def _iso(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _now() -> datetime:
    return datetime.now(timezone.utc)


# ── settings ──────────────────────────────────────────────────────────────────

def load_prefs(user_id: int) -> dict:
    with db() as conn:
        row = conn.execute("SELECT data FROM reminder_prefs WHERE user_id=?", (user_id,)).fetchone()
    stored = json.loads(row["data"]) if row else {}
    return {**DEFAULT_PREFS, **stored, "kinds": {k: {**v, **stored.get("kinds", {}).get(k, {})} for k, v in DEFAULT_PREFS["kinds"].items()}}


def _clock(value: str) -> str:
    try:
        return datetime.strptime(str(value), "%H:%M").strftime("%H:%M")
    except ValueError:
        raise ReminderError("Podaj godzinę w postaci 22:00")


def save_prefs(user_id: int, body: dict, trusted: bool) -> None:
    stored = {p["id"]: p for p in load_prefs(user_id)["push"]}
    zone = body.get("timezone") or ""
    if zone and zone not in available_timezones():
        raise ReminderError("Nieznana strefa czasowa")
    kinds = body.get("kinds") or {}
    checkin = {}
    for code, hours in (body.get("checkin") or {}).items():
        code = str(code).strip().upper()
        if not (len(code) == 2 and code.isalnum()) or not 1 <= int(hours) <= 2000:
            raise ReminderError("Linia lotnicza ma dwuznakowy kod, a odprawa otwiera się od 1 do 2000 godzin przed odlotem")
        checkin[code] = int(hours)
    push = []
    for raw in (body.get("push") or [])[:10]:
        target = notify_service.clean_target(raw, trusted)
        old = stored.get(target["id"])
        # An empty token keeps the stored one, but only for the same address.
        token = raw.get("token") or ""
        target["token"] = _encrypt_setting(token) if token else (old["token"] if old and old["url"] == target["url"] else "")
        push.append(target)
    quiet = body.get("quiet") or {}
    prefs = {
        "kinds": {k: {"on": bool(kinds.get(k, {}).get("on", True)), "lead": min(MAX_LEAD, max(0, int(kinds.get(k, {}).get("lead", lead))))}
                  for k, lead in KINDS.items()},
        "checkin": checkin,
        "quiet": {"on": bool(quiet.get("on")), "from": _clock(quiet.get("from", "22:00")), "to": _clock(quiet.get("to", "07:00"))},
        "timezone": zone, "email": bool(body.get("email")), "phone": bool(body.get("phone", True)), "push": push,
    }
    with db() as conn:
        conn.execute("INSERT INTO reminder_prefs (user_id, data) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data", (user_id, json.dumps(prefs)))


def view_prefs(user_id: int) -> dict:
    prefs = load_prefs(user_id)
    user = get_user_by_id(user_id)
    return {
        **prefs,
        "push": [{**{k: p[k] for k in ("id", "type", "url", "on")}, "hasToken": bool(p["token"]), "error": _failed.get((user_id, p["id"]), (0, ""))[1]} for p in prefs["push"]],
        "address": user.email if user else "", "emailError": _failed.get((user_id, "email"), (0, ""))[1],
        "mailReady": modules.is_active("mail"), "phoneReady": modules.is_active("mobile"),
        "homeTimezone": instance.home_timezone(), "airlines": CHECKIN_HOURS, "defaultCheckin": DEFAULT_CHECKIN,
    }


# ── what to remind about ──────────────────────────────────────────────────────

@lru_cache(maxsize=256)
def _zone(name: str) -> ZoneInfo:
    try:
        return ZoneInfo(name)
    except (KeyError, ValueError, OSError):
        return ZoneInfo(instance.home_timezone())


def _moment(value, tz: str = "", clock: str = "09:00") -> Optional[datetime]:
    """Local time of a booking as an absolute one; a bare date means ``clock`` that day."""
    text = str(value or "").strip().replace(" ", "T")
    if len(text) < 10:
        return None
    try:
        parsed = datetime.fromisoformat(text if len(text) > 10 else f"{text}T{clock}")
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=_zone(tz or instance.home_timezone()))


def _day(value) -> Optional[date]:
    try:
        return date.fromisoformat(str(value or "")[:10])
    except ValueError:
        return None


def _fmt(value) -> str:
    text = str(value or "").replace(" ", "T")
    day = _day(text)
    return (day.strftime("%d.%m.%Y") if day else "") + (f" {text[11:16]}" if len(text) >= 16 else "")


def _nights(days: list[date]) -> str:
    """1, 2, 3, 7 May → "1-3.05, 7.05"."""
    groups: list[list[date]] = []
    for d in days:
        if groups and d - groups[-1][-1] == timedelta(days=1):
            groups[-1].append(d)
        else:
            groups.append([d])
    return ", ".join(g[0].strftime("%d.%m") if len(g) == 1 else f"{g[0]:%d.%m}-{g[-1]:%d.%m}" for g in groups)


def _rows(conn, table: str, owner: int, travel_id: str) -> list[dict]:
    return [{**json.loads(r["data"]), "id": r["id"]}
            for r in conn.execute(f"SELECT id, data FROM {table} WHERE user_id=? AND travel_id=?", (owner, travel_id))]


def _trips(owner: int, today: date) -> list[dict]:
    """Trips that have not ended (a day of margin for time zones), with their bookings."""
    out = []
    with db() as conn:
        for row in conn.execute("SELECT id, data FROM travels WHERE user_id=?", (owner,)).fetchall():
            trip = json.loads(row["data"])
            end = _day(trip.get("endDate")) or _day(trip.get("startDate"))
            if end and end < today - timedelta(days=1):
                continue
            out.append({"id": row["id"], "name": trip.get("name") or "", "start": _day(trip.get("startDate")), "end": end,
                        "stays": [a for a in trip.get("accommodation") or [] if isinstance(a, dict)],
                        "todo": ((((trip.get("planView") or {}).get("modules") or {}).get("bookings")) or {}).get("items") or [],
                        "flights": _rows(conn, "flights", owner, row["id"]),
                        "others": _rows(conn, "other_transports", owner, row["id"]),
                        "cars": _rows(conn, "car_trips", owner, row["id"])})
    return out


def _missing_nights(trip: dict, today: date) -> list[date]:
    if not trip["start"] or not trip["end"]:
        return []
    covered: set[date] = set()

    def cover(start: Optional[date], end: Optional[date]) -> None:
        while start and end and start < end and len(covered) < 1000:
            covered.add(start)
            start += timedelta(days=1)

    for stay in trip["stays"]:
        cover(_day(effective_checkin(stay)), _day(effective_checkout(stay)))
    # A night spent on the way needs no bed. The date of arrival is the one at
    # the destination, so a flight east over midnight counts as well.
    for leg in trip["flights"] + trip["others"]:
        cover(_day(leg.get("departureTime")), _day(leg.get("arrivalTime")))
    for leg in trip["cars"]:
        cover(_day(leg.get("date")), _day(leg.get("arrivalDate")))
    first = max(trip["start"], today)
    return [d for d in (first + timedelta(days=n) for n in range((trip["end"] - first).days)) if d not in covered]


def _money(amount, currency) -> str:
    return f"{float(amount):g} {currency or main_currency()}"


def _documents(user_id: int) -> list[dict]:
    if not modules.is_active("documents"):
        return []
    from . import document_service
    return document_service.list_for(user_id)


def compute(user_id: int, now: Optional[datetime] = None) -> list[Reminder]:
    """Every reminder of this person that has not expired, earliest first."""
    now = now or _now()
    prefs = load_prefs(user_id)
    today = now.astimezone(_zone(prefs["timezone"])).date()
    owner = get_effective_user_id(user_id)
    out: list[Reminder] = []

    def add(kind: str, key: str, title: str, text: str, at: Optional[datetime], *, sig: Optional[list[str]] = None, trip: Optional[dict] = None,
            link: str = "", fire: Optional[datetime] = None, until: Optional[datetime] = None) -> None:
        rule = prefs["kinds"][kind]
        if not rule["on"] or at is None:
            return
        until = until or at
        if until <= now:
            return
        out.append(Reminder(f"{kind}:{key}", kind, title, text.strip(), sig or [_iso(at)], at, fire or at - timedelta(hours=rule["lead"]), until,
                            trip and trip["id"], trip["name"] if trip else "", link))

    trips = _trips(owner, today)
    for trip in trips:
        base = f"/travel/{trip['id']}"
        bookings = []  # (record, name, time zone)
        for f in trip["flights"]:
            start, end = f.get("from") or {}, f.get("to") or {}
            number = (f.get("flightNumber") or "").strip()
            name = " ".join(x for x in (number, f"{start.get('city') or start.get('airport') or ''} → {end.get('city') or end.get('airport') or ''}") if x)
            zone = start.get("timezone") or ""
            bookings.append((f, name, zone))
            if len(str(f.get("departureTime") or "")) < 16:
                continue
            leaves = _moment(f["departureTime"], zone)
            add("departure", f["id"], t("Wylot: {name}", name=name), t("{when}, czas miejscowy.", when=_fmt(f["departureTime"])), leaves, trip=trip, link=base + "/transport")
            opens = _moment(f.get("checkInOpens"), zone)
            rule = t("Odlot {when}.", when=_fmt(f["departureTime"]))
            if not opens and leaves:
                hours = prefs["checkin"].get(number[:2].upper()) or CHECKIN_HOURS.get(number[:2].upper(), DEFAULT_CHECKIN)
                opens = leaves - timedelta(hours=hours)
                rule = t("Odlot {when}. Otwarcie odprawy według reguły {hours} h przed odlotem; sprawdź u przewoźnika.", when=_fmt(f["departureTime"]), hours=hours)
            if opens and leaves:
                ref = f" {t('Rezerwacja {ref}.', ref=f['bookingRef'])}" if f.get("bookingRef") else ""
                add("checkin", f["id"], t("Otwiera się odprawa: {name}", name=name), rule + ref, opens, trip=trip, link=base + "/transport",
                    fire=opens - timedelta(hours=prefs["kinds"]["checkin"]["lead"]), until=leaves)
        for leg in trip["others"]:
            name = f"{leg.get('from') or ''} → {leg.get('to') or ''}"
            zone = leg.get("timezone") or ""
            bookings.append((leg, name, zone))
            if leg.get("type") in ("train", "bus", "ferry") and len(str(leg.get("departureTime") or "")) >= 16:
                add("departure", leg["id"], t("Odjazd: {name}", name=name), t("{when}, czas miejscowy.", when=_fmt(leg["departureTime"])),
                    _moment(leg["departureTime"], zone), trip=trip, link=base + "/transport")
        for n, stay in enumerate(trip["stays"]):
            stay = {**stay, "id": f"{trip['id']}.{stay.get('id') or n}"}
            name = stay.get("name") or stay.get("city") or ""
            zone = stay.get("timezone") or ""
            bookings.append((stay, name, zone))
            booked = effective_checkin(stay)
            add("stay", stay["id"], t("Nocleg: {name}", name=name), t("Zameldowanie {when}, czas miejscowy.", when=_fmt(booked)),
                _moment(booked, zone, "15:00"), trip=trip, link=base)
        for car in trip["cars"]:
            bookings.append((car, f"{car.get('from') or ''} → {car.get('to') or ''}", car.get("timezone") or ""))

        for rec, name, zone in bookings:
            link = base + ("" if "checkOut" in rec else "/transport")
            if rec.get("paymentDue"):
                # The whole day counts: a payment due today is not overdue yet.
                at = _moment(str(rec["paymentDue"])[:10], clock="23:59")
                text = t("{amount} do zapłaty do {when}.", amount=_money(rec["amountDue"], rec.get("currency") or rec.get("tripCurrency")), when=_fmt(rec["paymentDue"])) \
                    if rec.get("amountDue") else t("Termin płatności {when}.", when=_fmt(rec["paymentDue"]))
                add("payment", rec["id"], t("Płatność: {name}", name=name), text, at, sig=[str(rec["paymentDue"])[:10]], trip=trip, link=link, until=at and at + OVERDUE)
            if rec.get("freeCancelUntil"):
                add("cancellation", rec["id"], t("Koniec darmowego anulowania: {name}", name=name),
                    t("Bez kosztów do {when}, czas miejscowy.", when=_fmt(rec["freeCancelUntil"])), _moment(rec["freeCancelUntil"], zone, "23:59"), trip=trip, link=link)

        for b in trip["todo"]:
            when = b.get("due") or b.get("forDate")
            if b.get("status") == "done" or not when:
                continue
            at = _moment(when, clock="23:59")
            rule = t("Termin {when}.", when=_fmt(when))
            if b.get("forDate") and b.get("due") and b["due"] != b["forDate"]:
                days = (date.fromisoformat(b["forDate"]) - date.fromisoformat(b["due"])).days
                rule = t("Termin {when}, dzień przed wizytą {visit}.", when=_fmt(when), visit=_fmt(b["forDate"])) if days == 1 \
                    else t("Termin {when}, {days} dni przed wizytą {visit}.", when=_fmt(when), days=days, visit=_fmt(b["forDate"]))
            fire = None
            opens = _moment(b.get("opens"), clock="00:00")
            if opens and at:
                rule += " " + t("Sprzedaż od {when}.", when=_fmt(b["opens"]))
                # Nothing to do before tickets are on sale; after that, the usual lead before the deadline.
                fire = max(opens, at - timedelta(hours=prefs["kinds"]["ticket"]["lead"]))
            add("ticket", f"{trip['id']}.{b.get('id')}", t("Do kupienia: {name}", name=b.get("title") or ""),
                f"{rule} {b.get('detail') or ''}", at, sig=[when], trip=trip, link=base + "/plan", fire=fire, until=at and at + OVERDUE)

        missing = _missing_nights(trip, today)
        if missing:
            add("lodging", trip["id"], t("Brakuje noclegu: {name}", name=trip["name"]), t("Noce bez rezerwacji: {nights}.", nights=_nights(missing)),
                _moment(trip["start"].isoformat(), clock="00:00"), sig=[d.isoformat() for d in missing], trip=trip, link=base,
                until=_moment(trip["end"].isoformat(), clock="23:59"))

    for doc in _documents(user_id):
        if doc["status"] == "needed":
            at = _moment(doc.get("due"), clock="23:59")
            add("document", doc["id"], t("Dokument do załatwienia: {name}", name=doc["name"]), f"{t('Termin {when}.', when=_fmt(doc.get('due')))} {doc.get('notes') or ''}",
                at, sig=[str(doc.get("due"))], link="/documents", until=at and at + OVERDUE)
            continue
        expires = _day(doc.get("expires"))
        if not expires:
            continue
        at = _moment(doc["expires"], clock="23:59")
        fire = at - timedelta(hours=prefs["kinds"]["document"]["lead"])
        text = t("Ważny do {when}.", when=_fmt(doc["expires"]))
        # It runs out during a planned trip: say it as soon as the trip is known.
        trip = next((x for x in trips if x["end"] and expires < x["end"]), None)
        if trip:
            fire = min(fire, now)
            text = t("Ważny do {when}, a podróż „{trip}” trwa do {end}.", when=_fmt(doc["expires"]), trip=trip["name"], end=_fmt(trip["end"].isoformat()))
        add("document", doc["id"], t("Dokument traci ważność: {name}", name=doc["name"]), text, at, trip=trip, link="/documents", fire=fire, until=at + OVERDUE)

    _with_states(user_id, out, now)
    return sorted(out, key=lambda r: (r.fire, r.at))


# ── decisions and what was sent ───────────────────────────────────────────────

def _same(sig: Iterable[str], known: Iterable[str]) -> bool:
    return set(sig) <= set(known)


def _with_states(user_id: int, reminders: list[Reminder], now: datetime) -> None:
    with db() as conn:
        states = {r["id"]: r for r in conn.execute("SELECT * FROM reminder_states WHERE user_id=?", (user_id,)).fetchall()}
    for r in reminders:
        row = states.get(r.id)
        if not row:
            continue
        r.sent = json.loads(row["sent"])
        if not _same(r.sig, json.loads(row["sig"])):
            continue
        if row["status"] != "snoozed" or row["snoozed_until"] > _iso(now):
            r.status, r.snoozed_until = row["status"], row["snoozed_until"]


def set_state(user_id: int, reminder_id: str, status: str, until: Optional[str] = None) -> None:
    if status not in STATUSES:
        raise ReminderError("Nieznany stan przypomnienia")
    found = next((r for r in compute(user_id) if r.id == reminder_id), None)
    if not found:
        raise ReminderError("Tego przypomnienia już nie ma")
    snoozed_until = None
    if status == "snoozed":
        moment = _moment(until)
        if not moment or moment <= _now():
            raise ReminderError("Wybierz późniejszą godzinę")
        snoozed_until = _iso(moment)
        found.sent = {}  # say it again when the time comes
    _store(user_id, found.id, found.sig, status, snoozed_until, found.sent)


def _store(user_id: int, reminder_id: str, sig: list[str], status: str, snoozed_until: Optional[str], sent: dict) -> None:
    with db() as conn:
        conn.execute("INSERT OR REPLACE INTO reminder_states (user_id, id, sig, status, snoozed_until, sent, updated_at) VALUES (?,?,?,?,?,?,?)",
                     (user_id, reminder_id, json.dumps(sig), status, snoozed_until, json.dumps(sent), _iso(_now())))


def _quiet_end(prefs: dict, moment: datetime) -> Optional[datetime]:
    """End of the quiet hours ``moment`` falls into."""
    quiet = prefs["quiet"]
    if not quiet["on"] or quiet["from"] == quiet["to"]:
        return None
    local = moment.astimezone(_zone(prefs["timezone"]))
    clock = local.strftime("%H:%M")
    over_midnight = quiet["from"] > quiet["to"]
    inside = (clock >= quiet["from"] or clock < quiet["to"]) if over_midnight else quiet["from"] <= clock < quiet["to"]
    if not inside:
        return None
    hour, minute = map(int, quiet["to"].split(":"))
    end = local.replace(hour=hour, minute=minute, second=0, microsecond=0)
    return end + timedelta(days=1) if end <= local else end


def notify_at(r: Reminder, prefs: dict) -> datetime:
    """When to make a sound: after the quiet hours, unless it would be too late."""
    at = datetime.strptime(r.snoozed_until, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc) if r.status == "snoozed" and r.snoozed_until else r.fire
    end = _quiet_end(prefs, at)
    return end if end and end < r.until else at


def view(user_id: int) -> dict:
    now, prefs = _now(), load_prefs(user_id)
    items = [{
        "id": r.id, "kind": r.kind, "title": r.title, "text": r.text, "at": _iso(r.at), "fireAt": _iso(r.fire), "notifyAt": _iso(notify_at(r, prefs)),
        "until": _iso(r.until), "status": r.status, "snoozedUntil": r.snoozed_until, "due": r.status == "open" and r.fire <= now,
        "travelId": r.travel_id, "travel": r.travel, "link": r.link, "sig": "|".join(r.sig),
    } for r in compute(user_id, now)]
    return {"items": items, "due": sum(i["due"] for i in items), "phone": prefs["phone"]}


# ── sending ───────────────────────────────────────────────────────────────────

RETRY_SECONDS = 15 * 60
_failed: dict[tuple[int, str], tuple[float, str]] = {}


def _channels(user_id: int, prefs: dict) -> list[dict]:
    out = [{**p, "token": _decrypt_setting(p["token"])} for p in prefs["push"] if p["on"]]
    user = get_user_by_id(user_id)
    if prefs["email"] and user and user.email and modules.is_active("mail"):
        out.append({"id": "email", "type": "email", "to": user.email, "name": user.username})
    return out


def _deliver(user_id: int, channel: dict, messages: list[dict]) -> bool:
    error = notify_service.send(channel, messages)
    key = (user_id, channel["id"])
    if error:
        _failed[key] = (time.monotonic(), error)
        logger.warning("Reminder channel %s of user %s: %s", channel["type"], user_id, error)
    else:
        _failed.pop(key, None)
    return not error


def dispatch(user_id: int, now: Optional[datetime] = None) -> int:
    """Send what is due through every channel of this person. Returns the number of messages."""
    now = now or _now()
    prefs = load_prefs(user_id)
    channels = _channels(user_id, prefs)
    if not channels:
        return 0
    count = 0
    due = [r for r in compute(user_id, now) if r.status == "open" and notify_at(r, prefs) <= now]
    for channel in channels:
        last = _failed.get((user_id, channel["id"]))
        if last and time.monotonic() - last[0] < RETRY_SECONDS:
            continue
        new = [r for r in due if not _same(r.sig, r.sent.get(channel["id"], []))]
        if not new:
            continue
        moved = {r.id for r in new if r.sent.get(channel["id"]) and r.kind in ("checkin", "departure", "stay")}
        messages = [{"id": r.id, "kind": r.kind, "title": r.title, "text": (t("Zmiana terminu. ") if r.id in moved else "") + r.text,
                     "at": _iso(r.at), "travel": r.travel, "url": instance.base_url().rstrip("/") + (r.link or "/reminders")} for r in new]
        if _deliver(user_id, channel, messages):
            count += len(new)
            for r in new:
                r.sent[channel["id"]] = r.sig
                _store(user_id, r.id, r.sig, r.status, r.snoozed_until, r.sent)
    return count


def test(user_id: int, channel_id: str) -> None:
    channel = next((c for c in _channels(user_id, load_prefs(user_id)) if c["id"] == channel_id), None)
    if not channel:
        raise ReminderError("Najpierw włącz i zapisz ten kanał")
    ok = _deliver(user_id, channel, [{"id": "test", "kind": "test", "title": t("Próbne powiadomienie"), "text": t("Powiadomienia działają."),
                                      "at": _iso(_now()), "travel": "", "url": instance.base_url().rstrip("/") + "/reminders"}])
    if not ok:
        raise ReminderError(_failed[(user_id, channel_id)][1])


def dispatch_all() -> None:
    with db() as conn:
        users = [r["user_id"] for r in conn.execute("SELECT p.user_id FROM reminder_prefs p JOIN users u ON u.id=p.user_id WHERE u.is_active=1").fetchall()]
    for user_id in users:
        try:
            dispatch(user_id)
        except Exception as exc:
            logger.warning("Reminders of user %s: %s", user_id, exc)


async def loop() -> None:
    await asyncio.sleep(45)
    while True:
        try:
            if modules.is_active("reminders"):
                await asyncio.to_thread(dispatch_all)
        except Exception as exc:
            logger.warning("Reminder loop: %s", exc)
        await asyncio.sleep(60)
