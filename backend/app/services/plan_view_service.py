"""Plan visualisation ("Plan podróży" → wizualizacja).

The scratchpad (``travels.data.plan`` — free blocks, pasted tables, images,
clippings) is the *input*. This module turns it, together with the trip's
real records (flights, stays, transports, activities, the party), into a
**modular** plan stored under ``travels.data.planView``::

    {"version": 1, "party": [...], "modules": {
        "overview": {...}, "days": [{...one module per date...}],
        "bookings": {...}, "tips": {...}}}

Every module carries its own ``updatedAt`` and can be regenerated alone
(``generate(scope="day:2027-01-24")``) so a change never re-mills the whole
document. Items the traveller already moved into real data (``status`` done /
skipped, ``recordRef``) survive any regeneration.

``execute_item`` is the bridge from plan to reality: it builds a normal record
(other transport or activity) from a plan item, saves it through
``editor_service`` and links it back to the item.
"""
from __future__ import annotations

import base64
import io
import json
import math
import re
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextvars import copy_context
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable, Dict, List, Optional, Tuple

from . import web_search
from .text_style import plain_dashes

ITEM_KINDS = ("transport", "flight", "stay", "sight", "activity", "free", "note")
MODES = ("walk", "train", "bus", "ferry", "metro", "tram", "taxi", "car", "bike", "flight", "other")
STATUSES = ("planned", "done", "skipped")
SOURCE_KINDS = ("flight", "accommodation", "otherTransport", "carTrip", "activity", "purchase")
TONES = ("info", "tip", "warn")
MAX_VIEW_BYTES = 1_500_000

_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_TIME = re.compile(r"^\d{1,2}:\d{2}$")
_ID_RE = re.compile(r"[^A-Za-z0-9_\-:.]")

# plan mode → canonical other_transports.type
MODE_TO_TRANSPORT = {
    "walk": "walk", "train": "train", "bus": "bus", "ferry": "ferry", "metro": "metro", "tram": "tram",
    "taxi": "taxi", "bike": "bicycle", "car": "other", "other": "other",
}


def _now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _sid(value: Any, prefix: str) -> str:
    text = _ID_RE.sub("", str(value or ""))[:80]
    return text or f"{prefix}-{uuid.uuid4().hex[:10]}"


def _s(value: Any, limit: int = 2000) -> str:
    if value is None or isinstance(value, bool):
        return ""
    if isinstance(value, (int, float)):
        value = f"{value:g}"
    if not isinstance(value, str):
        return ""
    return plain_dashes(value.strip())[:limit]


def _num(value: Any, lo: float = 0, hi: float = 10_000_000) -> Optional[float]:
    if value is None or value == "" or isinstance(value, bool):
        return None
    try:
        out = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(out) or out < lo or out > hi:
        return None
    return round(out, 6)


def _time(value: Any) -> str:
    text = _s(value, 8)
    if not _TIME.match(text):
        return ""
    h, m = text.split(":")
    return f"{int(h):02d}:{m}" if int(h) < 24 and int(m) < 60 else ""


def _link(value: Any) -> str:
    text = _s(value, 1000)
    return text if text.startswith(("http://", "https://")) else ""


def _point(raw: Any) -> Optional[Dict[str, Any]]:
    if not isinstance(raw, dict):
        return None
    name = _s(raw.get("name"), 200)
    lat, lon = _num(raw.get("lat"), -90, 90), _num(raw.get("lon"), -180, 180)
    if not name and lat is None:
        return None
    out: Dict[str, Any] = {"name": name}
    if lat is not None and lon is not None:
        out["lat"], out["lon"] = round(lat, 6), round(lon, 6)
    if raw.get("query"):
        out["query"] = _s(raw.get("query"), 200)
    return out


def _path(raw: Any) -> Optional[List[List[float]]]:
    if not isinstance(raw, list) or len(raw) < 2:
        return None
    pts = []
    for p in raw[:2000]:
        if isinstance(p, (list, tuple)) and len(p) >= 2:
            lat, lon = _num(p[0], -90, 90), _num(p[1], -180, 180)
            if lat is not None and lon is not None:
                pts.append([round(lat, 5), round(lon, 5)])
    return pts if len(pts) >= 2 else None


def _ref(raw: Any) -> Optional[Dict[str, str]]:
    if isinstance(raw, dict) and raw.get("kind") in SOURCE_KINDS and raw.get("id"):
        return {"kind": raw["kind"], "id": _sid(raw.get("id"), "rec")}
    return None


# ── validation ───────────────────────────────────────────────────────────────

def clean_item(raw: Any) -> Dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValueError("item")
    kind = raw.get("kind") if raw.get("kind") in ITEM_KINDS else "note"
    item: Dict[str, Any] = {"id": _sid(raw.get("id"), "it"), "kind": kind, "title": _s(raw.get("title"), 240)}
    for key in ("time", "endTime"):
        t = _time(raw.get(key))
        if t:
            item[key] = t
    for key in ("place", "from", "to"):
        p = _point(raw.get(key))
        if p:
            item[key] = p
    if raw.get("mode") in MODES:
        item["mode"] = raw["mode"]
    for key, lo, hi in (("duration", 0, 10_000), ("distanceKm", 0, 50_000), ("price", 0, 10_000_000), ("priceTotal", 0, 10_000_000)):
        v = _num(raw.get(key), lo, hi)
        if v is not None:
            item[key] = int(v) if key == "duration" else v
    if not raw.get("priceNote") and not item.get("price") and not item.get("priceTotal"):
        # A zero price on a walk or a free slot is noise, not information.
        item.pop("price", None)
        item.pop("priceTotal", None)
    if item.get("price") is not None or item.get("priceTotal") is not None:
        item["currency"] = (_s(raw.get("currency"), 8) or "EUR").upper()
        item["priceBasis"] = "group" if raw.get("priceBasis") == "group" else "person"
    for key, limit in (("priceNote", 300), ("note", 6000), ("operator", 200), ("schedule", 600)):
        if raw.get(key):
            item[key] = _s(raw.get(key), limit)
    path = _path(raw.get("path"))
    if path:
        item["path"] = path
    booking = raw.get("booking")
    if isinstance(booking, dict) and (booking.get("required") or booking.get("ref") or booking.get("link")):
        b: Dict[str, Any] = {"required": booking.get("required") is True}
        if booking.get("ref"):
            b["ref"] = _s(booking.get("ref"), 120)
        if _link(booking.get("link")):
            b["link"] = _link(booking.get("link"))
        if booking.get("status") in ("todo", "done"):
            b["status"] = booking["status"]
        item["booking"] = b
    alts = raw.get("alternatives")
    if isinstance(alts, list):
        clean = [_s(a, 400) for a in alts[:6] if _s(a, 400)]
        if clean:
            item["alternatives"] = clean
    src = _ref(raw.get("source"))
    if src:
        item["source"] = src
    rec = _ref(raw.get("recordRef"))
    if rec:
        item["recordRef"] = rec
    item["status"] = raw.get("status") if raw.get("status") in STATUSES else "planned"
    if raw.get("optional") is True:
        item["optional"] = True
    return item


def _clean_day(raw: Any) -> Dict[str, Any]:
    if not isinstance(raw, dict) or not _DATE.match(str(raw.get("date") or "")):
        raise ValueError("day")
    items = raw.get("items") or []
    if not isinstance(items, list) or len(items) > 120:
        raise ValueError("items")
    day: Dict[str, Any] = {
        "id": f"day-{raw['date']}",
        "date": raw["date"],
        "title": _s(raw.get("title"), 200),
        "base": _s(raw.get("base"), 120),
        "summary": _s(raw.get("summary"), 3000),
        "items": [clean_item(i) for i in items],
        "updatedAt": _s(raw.get("updatedAt"), 40) or _now(),
    }
    for key, limit in (("pace", 20), ("weatherNote", 400)):
        if raw.get(key):
            day[key] = _s(raw.get(key), limit)
    notes = raw.get("notes")
    if isinstance(notes, list):
        day["notes"] = [_s(n, 1500) for n in notes[:12] if _s(n, 1500)]
    return day


def _clean_booking(raw: Any) -> Dict[str, Any]:
    if not isinstance(raw, dict) or not _s(raw.get("title"), 240):
        raise ValueError("booking")
    out: Dict[str, Any] = {
        "id": _sid(raw.get("id"), "bk"),
        "title": _s(raw.get("title"), 240),
        "status": "done" if raw.get("status") == "done" else "todo",
    }
    for key, limit in (("detail", 1500), ("ref", 120), ("forDate", 10), ("due", 10), ("itemId", 80)):
        if raw.get(key):
            out[key] = _s(raw.get(key), limit)
    for key in ("forDate", "due"):
        if key in out and not _DATE.match(out[key]):
            out.pop(key)
    # Deadlines hang on the day of the visit: "buy N days before" and "sales open N days before".
    # The server turns them into dates, so a regenerated or moved day moves its deadline too.
    for key, hi in (("buyDaysBefore", 365), ("opensDaysBefore", 400)):
        n = _num(raw.get(key), 0, hi)
        if n is not None:
            out[key] = int(n)
    if out.get("forDate"):
        visit = date.fromisoformat(out["forDate"])
        if "buyDaysBefore" in out:
            out["due"] = (visit - timedelta(days=out["buyDaysBefore"])).isoformat()
        if "opensDaysBefore" in out:
            out["opens"] = (visit - timedelta(days=out["opensDaysBefore"])).isoformat()
        # A purchase deadline after the day it is needed for makes no sense: the day itself is the latest.
        if out.get("due") and out["due"] > out["forDate"]:
            out["due"] = out["forDate"]
    if _link(raw.get("link")):
        out["link"] = _link(raw.get("link"))
    price = _num(raw.get("price"))
    if price is not None:
        out["price"] = price
        out["currency"] = (_s(raw.get("currency"), 8) or "EUR").upper()
    src = _ref(raw.get("source"))
    if src:
        out["source"] = src
    return out


def _clean_party(raw: Any) -> List[Dict[str, Any]]:
    out = []
    for p in (raw or [])[:40] if isinstance(raw, list) else []:
        if isinstance(p, dict) and _s(p.get("name"), 80):
            entry: Dict[str, Any] = {"name": _s(p.get("name"), 80)}
            age = _num(p.get("age"), 0, 120)
            if age is not None:
                entry["age"] = int(age)
            out.append(entry)
    return out


def clean_view(raw: Any) -> Dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValueError("view")
    mods = raw.get("modules") if isinstance(raw.get("modules"), dict) else {}
    out_mods: Dict[str, Any] = {}
    ov = mods.get("overview")
    if isinstance(ov, dict):
        out_mods["overview"] = {
            "title": _s(ov.get("title"), 200),
            "lede": _s(ov.get("lede"), 4000),
            "highlights": [_s(h, 300) for h in (ov.get("highlights") or [])[:12] if _s(h, 300)] if isinstance(ov.get("highlights"), list) else [],
            "updatedAt": _s(ov.get("updatedAt"), 40) or _now(),
        }
    days = mods.get("days")
    if isinstance(days, list):
        if len(days) > 400:
            raise ValueError("days")
        cleaned = {}
        for d in days:
            day = _clean_day(d)
            cleaned[day["date"]] = day
        out_mods["days"] = [cleaned[k] for k in sorted(cleaned)]
    bk = mods.get("bookings")
    if isinstance(bk, dict) and isinstance(bk.get("items"), list):
        out_mods["bookings"] = {"items": [_clean_booking(b) for b in bk["items"][:200]], "updatedAt": _s(bk.get("updatedAt"), 40) or _now()}
    tips = mods.get("tips")
    if isinstance(tips, dict) and isinstance(tips.get("items"), list):
        items = []
        for t in tips["items"][:40]:
            if isinstance(t, dict) and _s(t.get("text"), 1500):
                items.append({"tone": t.get("tone") if t.get("tone") in TONES else "info", "text": _s(t.get("text"), 1500)})
        out_mods["tips"] = {"items": items, "updatedAt": _s(tips.get("updatedAt"), 40) or _now()}
    view: Dict[str, Any] = {"version": 1, "party": _clean_party(raw.get("party")), "modules": out_mods}
    if sources := web_search.clean_sources([s for s in raw["sources"] if isinstance(s, dict)] if isinstance(raw.get("sources"), list) else []):
        view["sources"] = sources[:40]
    for key in ("generatedAt", "model", "author"):
        if raw.get(key):
            view[key] = _s(raw.get(key), 80)
    # de-duplicate item ids across the document (execute_item addresses them)
    seen: set = set()
    for day in out_mods.get("days", []):
        for it in day["items"]:
            if it["id"] in seen:
                it["id"] = f"it-{uuid.uuid4().hex[:10]}"
            seen.add(it["id"])
    if len(json.dumps(view)) > MAX_VIEW_BYTES:
        raise ValueError("too big")
    return view


# ── storage ──────────────────────────────────────────────────────────────────

def _load(conn, user_id: int, travel_id: str) -> dict:
    row = conn.execute("SELECT data FROM travels WHERE id = ? AND user_id = ?", (travel_id, user_id)).fetchone()
    if not row:
        raise LookupError("travel")
    return json.loads(row[0])


def get_view(user_id: int, travel_id: str) -> Optional[dict]:
    from ..database import db

    with db() as conn:
        travel = _load(conn, user_id, travel_id)
    view = travel.get("planView")
    return view if isinstance(view, dict) else None


def save_view(user_id: int, travel_id: str, view: dict, keep_previous: bool = False) -> dict:
    from ..database import db
    from .media_security import strip_media_signatures_deep

    view = clean_view(strip_media_signatures_deep(view))
    with db() as conn:
        travel = _load(conn, user_id, travel_id)
        if keep_previous and isinstance(travel.get("planView"), dict):
            travel["planViewPrevious"] = {k: v for k, v in travel["planView"].items()}
        travel["planView"] = view
        conn.execute("UPDATE travels SET data = ? WHERE id = ? AND user_id = ?", (json.dumps(travel), travel_id, user_id))
    return view


def restore_previous(user_id: int, travel_id: str) -> Optional[dict]:
    from ..database import db

    with db() as conn:
        travel = _load(conn, user_id, travel_id)
        prev = travel.get("planViewPrevious")
        if not isinstance(prev, dict):
            return None
        travel["planViewPrevious"], travel["planView"] = travel.get("planView"), prev
        conn.execute("UPDATE travels SET data = ? WHERE id = ? AND user_id = ?", (json.dumps(travel), travel_id, user_id))
    return prev


# ── trip facts (the "realia") ────────────────────────────────────────────────

def _dt(value: Any) -> str:
    return _s(value, 16).replace(" ", "T")


def _coords(value: Any) -> Optional[List[float]]:
    if isinstance(value, (list, tuple)) and len(value) >= 2:
        lat, lon = _num(value[0], -90, 90), _num(value[1], -180, 180)
        if lat is not None and lon is not None:
            return [lat, lon]
    return None


def party_of(travel: dict, view: Optional[dict]) -> List[Dict[str, Any]]:
    party = (view or {}).get("party") or []
    if party:
        return party
    return [{"name": str(p)} for p in travel.get("participants") or [] if str(p).strip()]


def _phase(start: str, end: str) -> str:
    """Whether the trip is still ahead, under way or over — it changes the tone of the plan."""
    today = date.today().isoformat()
    if end and end[:10] < today:
        return "finished"
    if start and start[:10] <= today:
        return "ongoing"
    return "upcoming"


def trip_facts(user_id: int, travel_id: str) -> Dict[str, Any]:
    """Everything that is already true about the trip — the model must plan around it."""
    from ..database import db

    with db() as conn:
        travel = _load(conn, user_id, travel_id)
        rows = {
            table: [json.loads(r[0]) for r in conn.execute(f"SELECT data FROM {table} WHERE travel_id = ? AND user_id = ?", (travel_id, user_id))]
            for table in ("flights", "other_transports", "car_trips", "expenses")
        }
    view = travel.get("planView") if isinstance(travel.get("planView"), dict) else None
    start, end = travel.get("startDate") or "", travel.get("endDate") or ""
    days: List[str] = []
    try:
        d0, d1 = date.fromisoformat(start[:10]), date.fromisoformat(end[:10])
        days = [(d0 + timedelta(days=i)).isoformat() for i in range((d1 - d0).days + 1)][:400]
    except ValueError:
        pass
    party = party_of(travel, view)
    flights = []
    for f in rows["flights"]:
        fr, to = f.get("from") or {}, f.get("to") or {}
        flights.append({
            "id": f.get("id"), "number": f.get("flightNumber"), "airline": f.get("airline"),
            "from": {"city": fr.get("city"), "airport": fr.get("airport"), "coords": _coords(fr.get("coordinates"))},
            "to": {"city": to.get("city"), "airport": to.get("airport"), "coords": _coords(to.get("coordinates"))},
            "departure": _dt(f.get("departureTime")), "arrival": _dt(f.get("arrivalTime")),
            "price": f.get("price"), "currency": f.get("currency"), "notes": _s(f.get("notes"), 600),
            "tickets": len(f.get("ticketUrls") or []),
        })
    stays = []
    for a in travel.get("accommodation") or []:
        stays.append({
            "id": a.get("id"), "name": a.get("name"), "city": a.get("city"), "address": a.get("address"),
            "coords": _coords(a.get("coordinates")), "checkIn": _dt(a.get("checkIn")), "checkOut": _dt(a.get("checkOut")),
            "price": a.get("price"), "currency": a.get("currency"), "provider": a.get("provider"),
            "checkInType": a.get("checkInType"), "notes": _s(a.get("notes"), 400),
        })
    transports = []
    for t in rows["other_transports"]:
        transports.append({
            "id": t.get("id"), "type": t.get("type"), "operator": t.get("operator"),
            "from": t.get("from"), "fromCoords": _coords(t.get("fromCoordinates")),
            "to": t.get("to"), "toCoords": _coords(t.get("toCoordinates")),
            "departure": _dt(t.get("departureTime")), "arrival": _dt(t.get("arrivalTime")),
            "price": t.get("price"), "currency": t.get("currency"), "notes": _s(t.get("notes"), 600),
            "tickets": len(t.get("ticketUrls") or []),
        })
    for c in rows["car_trips"]:
        transports.append({"id": c.get("id"), "type": "car", "from": c.get("from"), "to": c.get("to"),
                           "departure": _dt(c.get("departureTime") or c.get("date")), "notes": _s(c.get("notes"), 300)})
    activities = []
    for e in rows["expenses"]:
        activities.append({
            "id": e.get("id"), "kind": e.get("kind") or "activity", "name": e.get("name"), "date": e.get("date"),
            "time": e.get("time"), "location": e.get("location"), "coords": _coords(e.get("coordinates")),
            "price": e.get("price"), "currency": e.get("currency"), "category": e.get("category"),
        })
    return {
        "travel": {"id": travel_id, "name": travel.get("name"), "start": start, "end": end, "days": days,
                   "today": date.today().isoformat(), "phase": _phase(start, end),
                   "nights": max(0, len(days) - 1), "countries": travel.get("countries") or [],
                   "cities": [{"city": c.get("city"), "dates": c.get("dates") or []} for c in travel.get("visitedCities") or [] if isinstance(c, dict)]},
        "party": party,
        "people": len(party) or 1,
        "children": [p for p in party if isinstance(p.get("age"), int) and p["age"] < 18],
        "flights": sorted(flights, key=lambda x: x["departure"] or ""),
        "stays": sorted(stays, key=lambda x: x["checkIn"] or ""),
        "transports": sorted(transports, key=lambda x: x.get("departure") or ""),
        "activities": sorted(activities, key=lambda x: (x.get("date") or "", x.get("time") or "")),
    }


# ── AI ───────────────────────────────────────────────────────────────────────

_SYSTEM = """Jesteś planistą podróży, który zamienia brudnopis użytkownika w przejrzysty, mądry plan dnia.
Zwracasz wyłącznie JSON.

Zasady:
- „Polecenie użytkownika”, jeśli jest w zapytaniu, ma pierwszeństwo przed brudnopisem i zasadą niżej: na jego podstawie wolno dodać, usunąć i przestawić punkty. Faktów (loty, noclegi, zarezerwowane przejazdy) nie zmienia.
- Poza tym planujesz WYŁĄCZNIE to, co jest w brudnopisie albo w faktach podróży (loty, noclegi, transporty, aktywności). Nie dopisujesz restauracji, kawiarni, sklepów ani atrakcji, których użytkownik nie wymienił.
- Wolno (i trzeba) dodać brakujące przejazdy, bez których plan nie działa: lotnisko ↔ nocleg, nocleg ↔ dworzec/port, powrót na nocleg wieczorem. Podaj środek transportu, czas, orientacyjną cenę i krótką instrukcję (skąd odjeżdża, gdzie kupić bilet).
- Fakty są nienaruszalne: godziny lotów, zameldowania/wymeldowania i zarezerwowanych transportów przepisujesz dokładnie i oznaczasz "source": {"kind": "...", "id": "..."} z faktów.
- Liczysz w realiach grupy: liczba osób i wiek (dzieci < 18 często wchodzą za darmo lub taniej — zaznacz to w priceNote i policz priceTotal dla całej grupy).
- Godziny mają się zgadzać: dojazd przed odjazdem z zapasem (lotnisko ok. 2 h, prom ok. 45 min, pociąg 10 min), ostatnie kursy powrotne zaznacz jako ostrzeżenie.
- Ceny: "price" w walucie lokalnej, "priceBasis": "person" (za osobę) lub "group" (za całość). "priceTotal" = koszt dla całej grupy. Gdy cena jest szacunkiem, napisz to w priceNote.
- Współrzędne: dla miejsc z faktów kopiuj je. Dla pozostałych podaj "query" do geokodera (nazwa + miasto + kraj po angielsku/lokalnie) oraz Twoje najlepsze lat/lon.
- Opcjonalne punkty (np. „może”, „do rozważenia”) oznacz "optional": true. Alternatywy z brudnopisu wpisz w "alternatives".
- Co trzeba zarezerwować lub kupić z wyprzedzeniem — "booking": {"required": true} (bilety z godziną wejścia, promy, wejściówki online).
- "travel.phase" mówi, czy wyjazd jest przed nami ("upcoming"), trwa ("ongoing") czy się odbył ("finished"). Po wyjeździe opisuj plan neutralnie (bez „pamiętaj, żeby…”, „przed odprawą…”); rezerwacje z faktów są wtedy załatwione, a wskazówki dotyczą tylko rozbieżności między brudnopisem a faktami.
- Imiona w biletach i notatkach bywają pełne, a w składzie zdrobnione (Ada = Adrianna, Wojtek = Wojciech) — to nie jest rozbieżność.
- Punktom bez kosztu (dojście pieszo, czas wolny, przesiadka) nie podawaj ceny.
- Teksty po polsku, rzeczowo, krótko. "note" może mieć markdown (listy „- ”). Linki i numery rezerwacji przepisuj dokładnie."""

_ITEM_SHAPE = (
    '{"time": "HH:MM", "endTime": "HH:MM", "kind": "transport|flight|stay|sight|activity|free|note", "title": "...", '
    '"place": {"name": "...", "query": "...", "lat": 0, "lon": 0}, '
    '"from": {"name": "...", "lat": 0, "lon": 0}, "to": {"name": "...", "lat": 0, "lon": 0}, '
    '"mode": "walk|train|bus|ferry|metro|tram|taxi|car|bike|flight|other", "operator": "...", "duration": minuty, "distanceKm": km, '
    '"schedule": "kursy, np. co 30 min, ostatni 20:19", "price": liczba, "priceTotal": liczba, "currency": "EUR", "priceBasis": "person|group", '
    '"priceNote": "...", "booking": {"required": true, "ref": "nr rezerwacji", "link": "https://..."}, '
    '"source": {"kind": "flight|accommodation|otherTransport|activity", "id": "..."}, "optional": false, "alternatives": ["..."], "note": "..."}'
)


def _ai(system: str, prompt: str, user_id: int, images: Optional[List[str]] = None, op: str = "plan_view") -> Tuple[dict, str]:
    from .openrouter_client import complete_json

    content: Any = prompt
    if images:
        content = [{"type": "text", "text": prompt}] + [{"type": "image_url", "image_url": {"url": u}} for u in images]
    parsed, model = complete_json(system, content, max_tokens=16000, usage_user_id=user_id, usage_operation=op, web=True)
    return (parsed if isinstance(parsed, dict) else {}), model


def scratchpad_text(travel: dict) -> str:
    from .travel_plan_service import plan_as_text

    return plan_as_text(((travel.get("plan") or {}).get("blocks")) or [], limit=40_000) or _legacy_text(travel.get("plan") or {})


def _legacy_text(plan: dict) -> str:
    out = []
    for r in plan.get("days") or []:
        out.append(f"{r.get('date')} {r.get('place') or ''}: {r.get('description') or ''}")
    if plan.get("notes"):
        out.append(plan["notes"])
    for sheet in plan.get("sheets") or []:
        rows = sheet.get("cells") or []
        if rows:
            cols = len(rows[0])
            for c in range(cols):  # sheets are laid out day-per-column
                col = [str((r[c] if c < len(r) else {}).get("v") or "") for r in rows]
                if any(col):
                    out.append(" | ".join(x for x in col if x))
    return "\n".join(out)[:40_000]


def _scratch_images(travel: dict, limit: int = 6) -> List[str]:
    """Images pasted into the scratchpad as data URIs (downscaled) for vision models."""
    from ..config import settings

    out: List[str] = []
    for block in ((travel.get("plan") or {}).get("blocks")) or []:
        if block.get("type") != "image":
            continue
        for img in block.get("images") or []:
            url = str(img.get("url") or "")
            if not url.startswith("/api/images/"):
                continue
            path = (settings.images_path / url[len("/api/images/"):].split("?")[0]).resolve()
            try:
                path.relative_to(settings.images_path.resolve())
                from PIL import Image

                with Image.open(path) as im:
                    im.thumbnail((1400, 1400))
                    if im.mode not in ("RGB", "L"):
                        im = im.convert("RGB")
                    buf = io.BytesIO()
                    im.save(buf, "JPEG", quality=80)
                out.append("data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode())
            except Exception:
                continue
            if len(out) >= limit:
                return out
    return out


def _facts_text(facts: dict) -> str:
    return json.dumps(facts, ensure_ascii=False, separators=(",", ":"))[:30_000]


def _scratch_for_day(text: str, day: str) -> str:
    """The whole scratchpad is small enough for most trips; for big ones keep lines near this date."""
    if len(text) < 14_000:
        return text
    d = date.fromisoformat(day)
    keys = {day, f"{d.day:02d}.{d.month:02d}", f"{d.month:02d}.{d.day:02d}", f"{d.day}.{d.month:02d}"}
    # A day table is one paragraph with a line per item, each starting with its date: take this day's
    # items and the last ones before it (where the night was spent), not the beginning of the table.
    paras = [p for para in text.split("\n\n") for p in (re.split(r"\n(?=\d{4}-\d{2}-\d{2} )", para) if len(para) > 3000 else [para])]
    eve = (d - timedelta(days=1)).isoformat()
    hits = [p for p in paras if any(k in p for k in keys) or p.startswith(eve)]
    return ("\n\n".join(hits) or text)[:14_000]


def _fixed_items(day: Optional[dict]) -> List[dict]:
    return [i for i in (day or {}).get("items", []) if i.get("status") in ("done", "skipped") or i.get("recordRef")]


def _geocode_missing(items: List[dict], geocode: Optional[Callable[[str], Optional[dict]]]) -> None:
    if geocode is None:
        return
    for it in items:
        for key in ("place", "from", "to"):
            p = it.get(key)
            if not p or not p.get("query"):
                continue
            try:
                hit = geocode(p["query"])
            except Exception:
                hit = None
            if hit:
                lat, lon = float(hit["lat"]), float(hit["lon"])
                # trust the geocoder unless it lands far from the model's guess (wrong namesake)
                if p.get("lat") is None or abs(lat - p["lat"]) + abs(lon - p["lon"]) < 1.0:
                    p["lat"], p["lon"] = round(lat, 6), round(lon, 6)
            p.pop("query", None)


def _default_geocode() -> Callable[[str], Optional[dict]]:
    from .geocoding_service import geocoding_service

    def geocode(q: str) -> Optional[dict]:
        hits = geocoding_service.search(q[:200], 1)
        return hits[0] if hits else None

    return geocode


def _instruction_text(instruction: str, current: Optional[dict] = None) -> str:
    if not instruction.strip():
        return ""
    text = f"\nPolecenie użytkownika (stosuj w części, która dotyczy tego zakresu):\n\"\"\"\n{instruction.strip()[:4000]}\n\"\"\"\n"
    if current and current.get("items"):
        brief = [{k: i.get(k) for k in ("time", "endTime", "title", "kind", "mode", "note", "source") if i.get(k)} for i in current["items"]]
        text += f"Obecny plan tego dnia (zmień to, czego dotyczy polecenie, resztę zostaw):\n{json.dumps(brief, ensure_ascii=False)[:8000]}\n"
    return text


def generate_day(user_id: int, travel: dict, facts: dict, day: str, previous: Optional[dict], scratch: str,
                 images: Optional[List[str]] = None, geocode: Optional[Callable] = None, instruction: str = "") -> Tuple[dict, str]:
    fixed = _fixed_items(previous)
    prompt = (
        f"Fakty podróży (JSON):\n{_facts_text(facts)}\n\n"
        f"Brudnopis użytkownika:\n\"\"\"\n{_scratch_for_day(scratch, day)}\n\"\"\"\n\n"
        f"Zaplanuj dzień {day} (tylko ten dzień). "
        + (f"Te punkty są już wykonane/odhaczone — nie powtarzaj ich, uwzględnij je w czasie: {json.dumps(fixed, ensure_ascii=False)}\n" if fixed else "")
        + _instruction_text(instruction, previous)
        + '\nZwróć: {"title": "krótki tytuł dnia", "base": "miasto noclegu", "summary": "2–3 zdania: rytm dnia, na co uważać", '
        '"pace": "lekki|średni|intensywny", "notes": ["uwagi"], "items": [' + _ITEM_SHAPE + ']}'
    )
    data, model = _ai(_SYSTEM, prompt, user_id, images, op="plan_view_day")
    data["date"] = day
    items = []
    for raw in data.get("items") or []:
        try:
            items.append(clean_item({**raw, "id": None, "status": None, "recordRef": None}) if isinstance(raw, dict) else None)
        except ValueError:
            continue
    items = [i for i in items if i and i.get("title")]
    _geocode_missing(items, geocode)
    fixed_titles = {(f.get("title") or "").lower() for f in fixed}
    fixed_sources = {json.dumps(f.get("source"), sort_keys=True) for f in fixed if f.get("source")}
    items = [i for i in items if i["title"].lower() not in fixed_titles and json.dumps(i.get("source"), sort_keys=True) not in fixed_sources]
    items = sorted(items + fixed, key=lambda i: i.get("time") or "99:99")
    data["items"] = items
    data["updatedAt"] = _now()
    return _clean_day(data), model


_FRAME_PROMPT = (
    'Zwróć: {"overview": {"title": "tytuł planu", "lede": "3–5 zdań: o czym jest ten wyjazd, jak jest ułożony, co jest najważniejsze", '
    '"highlights": ["najważniejsze punkty, maks. 8"]}, '
    '"bookings": [{"title": "co zarezerwować/kupić", "detail": "gdzie, ile, na kiedy", "forDate": "RRRR-MM-DD", "buyDaysBefore": liczba, "opensDaysBefore": liczba, '
    '"link": "https://...", "price": liczba, "currency": "EUR", "status": "todo|done", "ref": "nr rezerwacji jeśli już jest", '
    '"source": {"kind": "...", "id": "..."}}], '
    '"tips": [{"tone": "info|tip|warn", "text": "praktyczna uwaga do całego wyjazdu"}]}\n'
    "Rezerwacje: wypisz WSZYSTKO, co trzeba kupić/zarezerwować wcześniej (bilety z godziną wejścia, promy, wejściówki online, noclegi bez potwierdzenia). "
    "To, co już jest w faktach (lot, nocleg, prom z biletem) — status done i source. Nie wymyślaj nic spoza planu dni.\n"
    "Terminy licz od dnia wizyty (forDate), nie od dzisiaj i nie wpisuj dat: buyDaysBefore = najpóźniej ile dni przed wizytą trzeba mieć bilet "
    "(z konkretnego powodu: miejsca się wyprzedają, obowiązkowa rezerwacja, sprzedaż kończy się wcześniej; 0 = można kupić w dniu wizyty), "
    "opensDaysBefore = ile dni przed wizytą rusza sprzedaż, jeśli wiadomo. Serwer sam policzy z tego daty. "
    "W detail opisz to tymi samymi liczbami."
)


def generate_frame(user_id: int, facts: dict, days: List[dict], scratch: str, instruction: str = "") -> Tuple[dict, str]:
    digest = [{"date": d["date"], "title": d.get("title"), "items": [
        {k: i.get(k) for k in ("id", "time", "title", "kind", "booking", "price", "priceTotal", "currency", "source", "optional") if i.get(k) is not None}
        for i in d.get("items", [])]} for d in days]
    prompt = (
        f"Fakty podróży (JSON):\n{_facts_text(facts)}\n\n"
        f"Plan dni (JSON):\n{json.dumps(digest, ensure_ascii=False)[:40_000]}\n\n"
        f"Brudnopis:\n\"\"\"\n{scratch[:12_000]}\n\"\"\"\n{_instruction_text(instruction)}\n{_FRAME_PROMPT}"
    )
    data, model = _ai(_SYSTEM, prompt, user_id, op="plan_view_frame")
    return data, model


def generate(user_id: int, travel_id: str, scope: str = "all", geocode: Optional[Callable] = None,
             runner: Optional[Callable[..., Tuple[dict, str]]] = None, instruction: str = "") -> dict:
    """Regenerate the whole view or one module and save it. ``scope``: all | frame | day:RRRR-MM-DD.
    ``instruction``: what the person asked for in their own words; it may add and remove items."""
    from ..database import db

    with db() as conn:
        travel = _load(conn, user_id, travel_id)
    facts = trip_facts(user_id, travel_id)
    scratch = scratchpad_text(travel)
    if not scratch.strip() and not instruction.strip() and not facts["flights"] and not facts["stays"]:
        raise ValueError("Brudnopis jest pusty, a podróż nie ma lotów ani noclegów — nie ma z czego zrobić planu.")
    view = travel.get("planView") if isinstance(travel.get("planView"), dict) else {"version": 1, "party": [], "modules": {}}
    view = json.loads(json.dumps(view))
    view.setdefault("modules", {})
    old_days = {d["date"]: d for d in view["modules"].get("days") or []}
    geocode = geocode if geocode is not None else _default_geocode()
    day_fn = runner or generate_day
    images = _scratch_images(travel)
    extra = {"instruction": instruction} if instruction.strip() else {}
    model = ""
    # A whole new plan starts its list of web pages afresh; one part adds to it.
    pages = [] if scope == "all" else list(view.get("sources") or [])

    if scope == "all" or scope.startswith("day:"):
        targets = facts["travel"]["days"] if scope == "all" else [scope[4:]]
        for d in targets:
            if not _DATE.match(d):
                raise ValueError("Nieprawidłowa data dnia.")
        with web_search.collecting() as web, ThreadPoolExecutor(max_workers=4) as pool:
            # each worker runs in a copy of this context: the language and the collected web pages
            jobs = [pool.submit(copy_context().run, day_fn, user_id, travel, facts, d, old_days.get(d), scratch, images, geocode, **extra) for d in targets]
            results = [job.result() for job in jobs]
        pages += web.sources
        for day, model in results:
            old_days[day["date"]] = day
        view["modules"]["days"] = [old_days[k] for k in sorted(old_days)]
    if scope in ("all", "frame"):
        with web_search.collecting() as web:
            data, model = generate_frame(user_id, facts, view["modules"].get("days") or [], scratch, **extra)
        pages += web.sources
        stamp = _now()
        if isinstance(data.get("overview"), dict):
            view["modules"]["overview"] = {**data["overview"], "updatedAt": stamp}
        old_status = {b.get("title", "").lower(): b.get("status") for b in (view["modules"].get("bookings") or {}).get("items", [])}
        bookings = []
        for b in data.get("bookings") or []:
            if isinstance(b, dict):
                if old_status.get(str(b.get("title", "")).lower()) == "done":
                    b["status"] = "done"
                bookings.append({**b, "id": None})
        view["modules"]["bookings"] = {"items": bookings, "updatedAt": stamp}
        if isinstance(data.get("tips"), list):
            view["modules"]["tips"] = {"items": data["tips"], "updatedAt": stamp}
    elif not scope.startswith("day:"):
        raise ValueError("Nieznany zakres generowania.")
    view["generatedAt"] = _now()
    if model:
        view["model"] = model
    view["author"] = "ai"
    view["sources"] = pages
    return save_view(user_id, travel_id, view, keep_previous=True)


# ── plan → reality ───────────────────────────────────────────────────────────

def find_item(view: dict, item_id: str) -> Tuple[Optional[dict], Optional[dict]]:
    for day in (view.get("modules") or {}).get("days") or []:
        for it in day.get("items") or []:
            if it.get("id") == item_id:
                return day, it
    return None, None


def item_total(item: dict, people: int) -> Optional[float]:
    if item.get("priceTotal") is not None:
        return float(item["priceTotal"])
    if item.get("price") is None:
        return None
    return float(item["price"]) * (people if item.get("priceBasis") != "group" else 1)


def _plus(date_s: str, time_s: str, minutes: Optional[int]) -> str:
    if not time_s:
        return ""
    start = datetime.fromisoformat(f"{date_s}T{time_s}")
    return (start + timedelta(minutes=int(minutes or 0))).strftime("%Y-%m-%dT%H:%M") if minutes else ""


def draft_record(item: dict, day: dict, people: int) -> Tuple[Optional[str], Dict[str, Any]]:
    """The normal record a plan item becomes. Returns (kind, record) — kind None when there is nothing to create."""
    if item.get("source"):
        return None, {}
    note_bits = [b for b in (item.get("note"), item.get("priceNote"), (item.get("booking") or {}).get("ref") and f"Rezerwacja: {item['booking']['ref']}") if b]
    notes = "\n".join(["Z planu podróży."] + note_bits)
    total = item_total(item, people)
    if item.get("kind") == "transport" or (item.get("mode") and item.get("mode") != "flight" and (item.get("from") or item.get("to"))):
        fr, to = item.get("from") or item.get("place") or {}, item.get("to") or {}
        dep = f"{day['date']}T{item['time']}" if item.get("time") else ""
        arr = f"{day['date']}T{item['endTime']}" if item.get("endTime") else _plus(day["date"], item.get("time", ""), item.get("duration"))
        rec: Dict[str, Any] = {
            "type": MODE_TO_TRANSPORT.get(item.get("mode") or "other", "other"),
            "operator": item.get("operator") or "",
            "from": fr.get("name") or "", "to": to.get("name") or "",
            "departureTime": dep, "arrivalTime": arr, "notes": notes,
        }
        if fr.get("lat") is not None:
            rec["fromCoordinates"] = [fr["lat"], fr["lon"]]
        if to.get("lat") is not None:
            rec["toCoordinates"] = [to["lat"], to["lon"]]
        if item.get("distanceKm") is not None:
            rec["distance"] = item["distanceKm"]
        if total is not None:
            rec["price"], rec["currency"] = round(total, 2), item.get("currency") or "EUR"
        return "otherTransport", rec
    if item.get("kind") == "flight":
        return None, {}
    place = item.get("place") or {}
    rec = {
        "kind": "activity", "name": item.get("title") or "Aktywność", "date": day["date"], "time": item.get("time") or "",
        "category": "Atrakcja", "location": place.get("name") or "", "notes": notes,
    }
    if place.get("lat") is not None:
        rec["coordinates"] = [place["lat"], place["lon"]]
    if total is not None:
        rec["price"], rec["currency"] = round(total, 2), item.get("currency") or "EUR"
    return "activity", rec


def execute_item(user_id: int, travel_id: str, item_id: str, override: Optional[dict] = None, dry_run: bool = False) -> Dict[str, Any]:
    """Move a plan item into the trip's real data (or just tick it when it is already a record)."""
    from . import editor_service

    view = get_view(user_id, travel_id)
    if not view:
        raise LookupError("view")
    day, item = find_item(view, item_id)
    if not item:
        raise LookupError("item")
    from ..database import db

    with db() as conn:
        travel = _load(conn, user_id, travel_id)
    people = len(party_of(travel, view)) or 1
    kind, rec = draft_record(item, day, people)
    if dry_run:
        return {"kind": kind, "record": rec, "item": item}
    if override and kind:
        rec = {**rec, **{k: v for k, v in override.items() if k not in ("id", "travelId")}}
    if kind == "otherTransport":
        new_id = editor_service.create_other_transport(user_id, travel_id, {**rec, "travelId": travel_id})
        item["recordRef"] = {"kind": "otherTransport", "id": new_id}
    elif kind == "activity":
        new_id = editor_service.create_expense_item(user_id, travel_id, {**rec, "travelId": travel_id})
        item["recordRef"] = {"kind": "activity", "id": new_id}
    elif item.get("source"):
        item["recordRef"] = item["source"]
    item["status"] = "done"
    saved = save_view(user_id, travel_id, view)
    return {"kind": kind, "recordRef": item.get("recordRef"), "view": saved}


def set_item_status(user_id: int, travel_id: str, item_id: str, status: str) -> dict:
    if status not in STATUSES:
        raise ValueError("status")
    view = get_view(user_id, travel_id)
    if not view:
        raise LookupError("view")
    _day, item = find_item(view, item_id)
    if not item:
        raise LookupError("item")
    item["status"] = status
    if status == "planned":
        item.pop("recordRef", None)
    return save_view(user_id, travel_id, view)
