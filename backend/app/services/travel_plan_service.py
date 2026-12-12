"""Travel plan document ("Plan podróży").

The plan is a document made of blocks — rich text, callouts, day schedules,
pasted sheets, checklists and trip maps (places + transport options). It lives
in ``travels.data.plan`` and is never linked to real records.

``clean_blocks`` validates what the editor sends; ``legacy_fields`` derives the
old ``days`` / ``notes`` / ``sheets`` keys so older clients (Android) keep
reading the plan. ``generate_days`` / ``generate_map`` ask the main AI slot for
a block body and return it **without saving**.
"""
from __future__ import annotations

import json
import math
import re
import uuid
from typing import Any, Callable, Dict, List, Optional
from ..instance import main_currency

BLOCK_TYPES = ("text", "callout", "days", "sheet", "checklist", "map", "divider", "image")
TRANSPORT_MODES = ("train", "bus", "car", "flight", "ferry", "walk", "bike", "taxi", "metro", "other")
PLACE_KINDS = ("city", "stay", "sight", "food", "transit", "other")
CALLOUT_TONES = ("info", "tip", "warn")
MAX_BLOCKS = 300

_ID_RE = re.compile(r"[^A-Za-z0-9_\-:.]")


def _sid(value: Any, prefix: str) -> str:
    text = _ID_RE.sub("", str(value or ""))[:80]
    return text or f"{prefix}-{uuid.uuid4().hex[:10]}"


def _s(value: Any, limit: int = 2000) -> str:
    if value is None:
        return ""
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        value = str(value)
    if not isinstance(value, str):
        raise ValueError("string")
    return value[:limit]


def _num(value: Any, lo: float, hi: float) -> Optional[float]:
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        raise ValueError("number")
    try:
        out = float(value)
    except (TypeError, ValueError):
        raise ValueError("number")
    if not math.isfinite(out) or out < lo or out > hi:
        raise ValueError("number")
    return round(out, 6)


def _day_row(raw: Any) -> Dict[str, str]:
    if not isinstance(raw, dict):
        raise ValueError("day")
    return {
        "id": _sid(raw.get("id"), "day"),
        "date": _s(raw.get("date"), 20),
        "time": _s(raw.get("time"), 20),
        "place": _s(raw.get("place"), 300),
        "description": _s(raw.get("description"), 6000),
    }


def _place(raw: Any) -> Dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValueError("place")
    out: Dict[str, Any] = {
        "id": _sid(raw.get("id"), "pl"),
        "name": _s(raw.get("name"), 200),
        "kind": raw.get("kind") if raw.get("kind") in PLACE_KINDS else "city",
    }
    lat, lon = _num(raw.get("lat"), -90, 90), _num(raw.get("lon"), -180, 180)
    if lat is not None and lon is not None:
        out["lat"], out["lon"] = lat, lon
    for key, limit in (("date", 20), ("note", 2000), ("address", 300)):
        if raw.get(key):
            out[key] = _s(raw.get(key), limit)
    nights = _num(raw.get("nights"), 0, 365)
    if nights is not None:
        out["nights"] = int(nights)
    return out


def _option(raw: Any) -> Dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValueError("option")
    out: Dict[str, Any] = {
        "id": _sid(raw.get("id"), "opt"),
        "mode": raw.get("mode") if raw.get("mode") in TRANSPORT_MODES else "other",
        "priceBasis": "group" if raw.get("priceBasis") == "group" else "person",
    }
    for key, limit in (("operator", 200), ("duration", 40), ("depart", 40), ("arrive", 40), ("note", 2000), ("currency", 8)):
        if raw.get(key):
            out[key] = _s(raw.get(key), limit)
    link = _s(raw.get("link"), 1000) if raw.get("link") else ""
    if link.startswith(("http://", "https://")):
        out["link"] = link
    price = _num(raw.get("price"), 0, 10_000_000)
    if price is not None:
        out["price"] = price
    for flag in ("chosen", "estimated"):
        if raw.get(flag) is True:
            out[flag] = True
    return out


def _leg(raw: Any, place_ids: set) -> Dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValueError("leg")
    options = raw.get("options") or []
    if not isinstance(options, list) or len(options) > 12:
        raise ValueError("options")
    out: Dict[str, Any] = {
        "id": _sid(raw.get("id"), "leg"),
        "from": _s(raw.get("from"), 80),
        "to": _s(raw.get("to"), 80),
        "options": [_option(o) for o in options],
    }
    if out["from"] not in place_ids or out["to"] not in place_ids:
        raise ValueError("leg endpoints")
    if raw.get("date"):
        out["date"] = _s(raw.get("date"), 20)
    return out


def _clean_block(raw: Any, clean_sheet: Callable[[Any], dict]) -> Dict[str, Any]:
    if not isinstance(raw, dict) or raw.get("type") not in BLOCK_TYPES:
        raise ValueError("block")
    kind = raw["type"]
    block: Dict[str, Any] = {"id": _sid(raw.get("id"), "blk"), "type": kind}
    if raw.get("title"):
        block["title"] = _s(raw.get("title"), 200)
    if kind == "text":
        block["md"] = _s(raw.get("md"), 200_000)
    elif kind == "callout":
        block["md"] = _s(raw.get("md"), 20_000)
        block["tone"] = raw.get("tone") if raw.get("tone") in CALLOUT_TONES else "info"
    elif kind == "days":
        rows = raw.get("rows") or []
        if not isinstance(rows, list) or len(rows) > 1000:
            raise ValueError("rows")
        block["rows"] = [_day_row(r) for r in rows]
    elif kind == "sheet":
        block["sheet"] = clean_sheet(raw.get("sheet"))
    elif kind == "checklist":
        items = raw.get("items") or []
        if not isinstance(items, list) or len(items) > 500:
            raise ValueError("items")
        cleaned = []
        for item in items:
            if not isinstance(item, dict):
                raise ValueError("item")
            entry: Dict[str, Any] = {"id": _sid(item.get("id"), "it"), "text": _s(item.get("text"), 1000), "done": item.get("done") is True}
            if item.get("due"):
                entry["due"] = _s(item.get("due"), 20)
            cleaned.append(entry)
        block["items"] = cleaned
    elif kind == "image":
        images = raw.get("images") or []
        if not isinstance(images, list) or len(images) > 40:
            raise ValueError("images")
        cleaned_images = []
        for img in images:
            if not isinstance(img, dict):
                raise ValueError("image")
            url = _s(img.get("url"), 1000)
            if not url.startswith(("/api/images/", "http://", "https://")):
                continue
            entry_img: Dict[str, Any] = {"id": _sid(img.get("id"), "img"), "url": url}
            if img.get("caption"):
                entry_img["caption"] = _s(img.get("caption"), 1000)
            cleaned_images.append(entry_img)
        block["images"] = cleaned_images
        block["md"] = _s(raw.get("md"), 20_000)
        block["layout"] = raw.get("layout") if raw.get("layout") in ("grid", "wide", "clip") else "grid"
    elif kind == "map":
        places = raw.get("places") or []
        legs = raw.get("legs") or []
        if not isinstance(places, list) or len(places) > 200 or not isinstance(legs, list) or len(legs) > 300:
            raise ValueError("map")
        block["places"] = [_place(p) for p in places]
        ids = {p["id"] for p in block["places"]}
        block["legs"] = [_leg(leg, ids) for leg in legs]
        people = _num(raw.get("people"), 1, 500)
        block["people"] = int(people) if people else 1
        block["currency"] = _s(raw.get("currency") or main_currency(), 8) or main_currency()
        if raw.get("note"):
            block["note"] = _s(raw.get("note"), 4000)
    return block


def clean_blocks(blocks: Any, clean_sheet: Callable[[Any], dict]) -> List[Dict[str, Any]]:
    if not isinstance(blocks, list) or len(blocks) > MAX_BLOCKS:
        raise ValueError("blocks")
    out = [_clean_block(b, clean_sheet) for b in blocks]
    seen: set = set()
    for block in out:  # duplicate ids would confuse the editor; re-key them
        if block["id"] in seen:
            block["id"] = f"blk-{uuid.uuid4().hex[:10]}"
        seen.add(block["id"])
    return out


def legacy_fields(blocks: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Old-shape view of a block plan (days / notes / sheets) for older clients."""
    days: List[Dict[str, str]] = []
    notes: List[str] = []
    sheets: List[dict] = []
    for block in blocks:
        kind = block["type"]
        if kind == "days":
            days.extend(block.get("rows", []))
        elif kind == "sheet":
            sheets.append(block["sheet"])
        elif kind in ("text", "callout") and block.get("md", "").strip():
            notes.append(block["md"].strip())
        elif kind == "checklist" and block.get("items"):
            head = f"### {block['title']}\n" if block.get("title") else ""
            notes.append(head + "\n".join(f"- [{'x' if i['done'] else ' '}] {i['text']}" for i in block["items"]))
        elif kind == "map":
            lines = [f"### {block.get('title') or 'Mapka wyjazdu'}"]
            names = {p["id"]: p["name"] for p in block.get("places", [])}
            for leg in block.get("legs", []):
                opts = leg.get("options") or []
                pick = next((o for o in opts if o.get("chosen")), opts[0] if opts else None)
                desc = f"- {names.get(leg['from'], '?')} → {names.get(leg['to'], '?')}"
                if pick:
                    desc += f" ({pick['mode']}"
                    if pick.get("price") is not None:
                        basis = "os." if pick["priceBasis"] == "person" else "wszyscy"
                        desc += f", {pick['price']:g} {pick.get('currency') or block.get('currency', '')} / {basis}"
                    desc += ")"
                lines.append(desc)
            if len(lines) > 1:
                notes.append("\n".join(lines))
    days.sort(key=lambda r: ((r.get("date") or "9999"), r.get("time") or ""))
    return {"days": days, "notes": "\n\n".join(notes), "sheets": sheets}


# ── AI ───────────────────────────────────────────────────────────────────────

_AI_TEXT_LIMIT = 24_000


def _travel_context(travel: dict) -> str:
    participants = travel.get("participants") or []
    parts = [
        f"Podróż: {travel.get('name') or '—'}",
        f"Termin: {travel.get('startDate') or '?'} – {travel.get('endDate') or '?'}",
        f"Kraje: {', '.join(travel.get('countries') or []) or 'nie podano'}",
        f"Liczba uczestników: {len(participants) or 'nie podano'}",
    ]
    return "\n".join(parts)


def plan_as_text(blocks: List[Dict[str, Any]], limit: int = 14_000) -> str:
    """Flatten the plan to text so the model can read what the user already wrote."""
    from_sheet = lambda sheet: (sheet.get("text") or "") if sheet.get("kind") == "text" else "\n".join(
        "\t".join(c.get("v", "") for c in row if not c.get("x")) for row in sheet.get("cells") or []
    )
    chunks: List[str] = []
    for block in blocks or []:
        kind = block.get("type")
        if kind in ("text", "callout"):
            chunks.append(block.get("md", ""))
        elif kind == "days":
            chunks.append("\n".join(f"{r.get('date')} {r.get('time')} {r.get('place')}: {r.get('description')}" for r in block.get("rows", [])))
        elif kind == "sheet" and isinstance(block.get("sheet"), dict):
            chunks.append(f"[{block['sheet'].get('title', 'Tabela')}]\n" + from_sheet(block["sheet"]))
        elif kind == "checklist":
            chunks.append("\n".join(f"- {i.get('text')}" for i in block.get("items", [])))
        elif kind == "image":
            caps = [img.get("caption") for img in block.get("images", []) if img.get("caption")]
            text = "\n".join(x for x in [block.get("title"), block.get("md"), *caps] if x)
            if text.strip():
                chunks.append("[Wycinek / obraz]\n" + text)
        elif kind == "map":
            names = {p["id"]: p.get("name") for p in block.get("places", [])}
            lines = [f"[Mapka: {block.get('title') or ''}]"] + [f"- {p.get('name')} {p.get('date') or ''} {p.get('note') or ''}" for p in block.get("places", [])]
            for leg in block.get("legs", []):
                for o in leg.get("options", []):
                    lines.append(f"- {names.get(leg['from'])} → {names.get(leg['to'])}: {o.get('mode')} {o.get('operator') or ''} {o.get('depart') or ''}-{o.get('arrive') or ''} {o.get('price') or ''} {o.get('currency') or ''}/{o.get('priceBasis')} {o.get('note') or ''}")
            chunks.append("\n".join(lines))
    return "\n\n".join(c for c in chunks if c.strip())[:limit]


def _load_travel(user_id: int, travel_id: str) -> dict:
    from ..database import db

    with db() as conn:
        row = conn.execute("SELECT data FROM travels WHERE id = ? AND user_id = ?", (travel_id, user_id)).fetchone()
    if not row:
        raise LookupError("travel")
    return json.loads(row[0])


_DAYS_SYSTEM = """Jesteś asystentem, który zamienia luźny tekst o planie wyjazdu na rozpiskę dni.
Zwracasz wyłącznie JSON. Nie wymyślasz atrakcji ani godzin, których nie ma w tekście — porządkujesz to, co podał użytkownik.
Daty w formacie RRRR-MM-DD (rok bierz z terminu podróży, gdy w tekście go brak), godziny HH:MM albo pusty napis.
Jeden punkt programu = jeden wiersz; kilka punktów jednego dnia to kilka wierszy z tą samą datą.
Opis (description) po polsku, zwięźle, może używać markdown (listy „- ”, **pogrubienie**). Linki i numery rezerwacji przepisuj dokładnie."""

_MAP_SYSTEM = """Jesteś asystentem, który z opisu wyjazdu buduje mapkę: miejsca i przejazdy między nimi.
Zwracasz wyłącznie JSON. Kolejność miejsc = kolejność trasy.
Przejazd (leg) łączy dwa miejsca z listy (indeksy od 0) i ma jedną lub więcej możliwości (options) — np. pociąg i autobus.
Ceny i czasy przepisuj z tekstu. Gdy tekst ich nie podaje, możesz podać rozsądny szacunek, ale wtedy ustaw "estimated": true.
priceBasis: "person" gdy cena jest za osobę, "group" gdy za wszystkich (np. auto, taksówka, prom z autem).
Jeśli tekst wskazuje wybraną opcję, oznacz ją "chosen": true (najwyżej jedna na przejazd).
query to zapytanie do geokodera po angielsku lub w lokalnym języku, np. "Hallstatt, Austria" albo "Wien Hauptbahnhof, Vienna"."""


def _ai(system: str, prompt: str, user_id: int) -> dict:
    from .openrouter_client import complete_json

    parsed, _model = complete_json(system, prompt, max_tokens=12000, usage_user_id=user_id, usage_operation="plan_generate")
    return parsed if isinstance(parsed, dict) else {}


def generate_days(user_id: int, travel_id: str, text: str, blocks: Optional[list] = None) -> Dict[str, Any]:
    travel = _load_travel(user_id, travel_id)
    source = (text or "").strip()[:_AI_TEXT_LIMIT] or plan_as_text(blocks or (travel.get("plan") or {}).get("blocks") or [])
    if not source.strip():
        raise ValueError("Wklej tekst planu albo dopisz coś do dokumentu — na razie nie ma z czego zrobić rozpiski.")
    prompt = (
        f"{_travel_context(travel)}\n\nTekst do uporządkowania:\n\"\"\"\n{source}\n\"\"\"\n\n"
        'Zwróć: {"title": "krótki tytuł rozpiski", "rows": [{"date": "RRRR-MM-DD", "time": "HH:MM", "place": "miejsce lub trasa", "description": "co w planie"}]}'
    )
    data = _ai(_DAYS_SYSTEM, prompt, user_id)
    rows = []
    for raw in data.get("rows") or []:
        if not isinstance(raw, dict):
            continue
        try:
            row = _day_row({**raw, "id": None})
        except ValueError:
            continue
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", row["date"]):
            row["date"] = ""
        if not re.fullmatch(r"\d{1,2}:\d{2}", row["time"]):
            row["time"] = ""
        if row["place"] or row["description"]:
            rows.append(row)
    rows.sort(key=lambda r: (r["date"] or "9999", r["time"]))
    return {"type": "days", "id": f"blk-{uuid.uuid4().hex[:10]}", "title": _s(data.get("title") or "Rozpiska dni", 200), "rows": rows}


def generate_map(user_id: int, travel_id: str, text: str, blocks: Optional[list] = None,
                 geocode: Optional[Callable[[str], Optional[dict]]] = None) -> Dict[str, Any]:
    travel = _load_travel(user_id, travel_id)
    doc = plan_as_text(blocks or (travel.get("plan") or {}).get("blocks") or [])
    source = "\n\n".join(x for x in ((text or "").strip()[:_AI_TEXT_LIMIT], doc) if x)
    if not source.strip():
        raise ValueError("Opisz trasę albo dopisz coś do dokumentu — na razie nie ma z czego zrobić mapki.")
    people = len(travel.get("participants") or []) or 1
    prompt = (
        f"{_travel_context(travel)}\n\nInformacje o wyjeździe:\n\"\"\"\n{source}\n\"\"\"\n\n"
        "Zwróć: {\"title\": \"tytuł mapki\", \"currency\": \"waluta cen, np. PLN lub EUR\", \"people\": liczba osób,\n"
        " \"places\": [{\"name\": \"nazwa po polsku\", \"query\": \"zapytanie do geokodera\", \"kind\": \"city|stay|sight|food|transit|other\", \"date\": \"RRRR-MM-DD lub pusty\", \"nights\": liczba nocy lub null, \"note\": \"krótka notatka\"}],\n"
        " \"legs\": [{\"from\": indeks, \"to\": indeks, \"date\": \"RRRR-MM-DD lub pusty\", \"options\": [{\"mode\": \"train|bus|car|flight|ferry|walk|bike|taxi|metro|other\", \"operator\": \"przewoźnik\", \"duration\": \"np. 2 h 15 min\", \"depart\": \"HH:MM\", \"arrive\": \"HH:MM\", \"price\": liczba lub null, \"currency\": \"waluta\", \"priceBasis\": \"person|group\", \"chosen\": true/false, \"estimated\": true/false, \"note\": \"\"}]}]}"
    )
    data = _ai(_MAP_SYSTEM, prompt, user_id)
    if geocode is None:
        from .geocoding_service import geocoding_service

        def geocode(q: str) -> Optional[dict]:
            hits = geocoding_service.search(q, 1)
            return hits[0] if hits else None

    places: List[Dict[str, Any]] = []
    for raw in (data.get("places") or [])[:60]:
        if not isinstance(raw, dict) or not str(raw.get("name") or "").strip():
            continue
        try:
            place = _place({**raw, "id": None, "lat": None, "lon": None})
        except ValueError:
            continue
        hit = None
        for q in (raw.get("query"), raw.get("name")):
            if isinstance(q, str) and q.strip():
                try:
                    hit = geocode(q.strip()[:200])
                except Exception:
                    hit = None
                if hit:
                    break
        if hit:
            place["lat"], place["lon"] = round(float(hit["lat"]), 6), round(float(hit["lon"]), 6)
        places.append(place)
    legs: List[Dict[str, Any]] = []
    for raw in (data.get("legs") or [])[:120]:
        if not isinstance(raw, dict):
            continue
        try:
            a, b = int(raw.get("from")), int(raw.get("to"))
        except (TypeError, ValueError):
            continue
        if not (0 <= a < len(places) and 0 <= b < len(places)) or a == b:
            continue
        options = []
        for opt in (raw.get("options") or [])[:8]:
            try:
                options.append(_option({**opt, "id": None}) if isinstance(opt, dict) else None)
            except ValueError:
                continue
        options = [o for o in options if o]
        chosen = [o for o in options if o.get("chosen")]
        for extra in chosen[1:]:
            extra.pop("chosen", None)
        leg: Dict[str, Any] = {"id": f"leg-{uuid.uuid4().hex[:10]}", "from": places[a]["id"], "to": places[b]["id"], "options": options}
        if isinstance(raw.get("date"), str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", raw["date"]):
            leg["date"] = raw["date"]
        legs.append(leg)
    try:
        ai_people = int(data.get("people") or 0)
    except (TypeError, ValueError):
        ai_people = 0
    currency = _s(data.get("currency") or main_currency(), 8).upper() or main_currency()
    return {
        "type": "map", "id": f"blk-{uuid.uuid4().hex[:10]}", "title": _s(data.get("title") or "Mapka wyjazdu", 200),
        "places": places, "legs": legs, "people": max(1, min(500, ai_people or people)), "currency": currency,
    }
