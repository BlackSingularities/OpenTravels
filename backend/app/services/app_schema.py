"""The shape of the application, for every AI that reads or writes records.

Single source: ``app/data/entity_schema.json``, generated from the frontend's
``config/entityFields.ts`` + ``constants.ts`` by ``tools/gen_entity_schema.mjs``
(the same descriptors the forms render from). On top of the per-field catalogue
this module states the storage model and invariants the forms enforce
implicitly — where each record lives, how records relate, which values the
server derives, the clock rules — so a model creating or editing data sees the
whole app, not a hand-written subset that drifts.

``normalize_record`` is the safety net on the way back: canonical enum values
(case-insensitive match, legacy Polish transport slugs, purchase ``type`` →
``category``), derived fields dropped, unknown keys reported.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

_SCHEMA_PATH = Path(__file__).resolve().parent.parent / "data" / "entity_schema.json"

# where each AI section is stored and what it is in the app
STORAGE = {
    "travel": "row in `travels`; JSON blob also embeds `accommodation[]` and `summary` (edited through their own sections)",
    "accommodation": "embedded in `travels.data.accommodation[]` (one stay = one item; targetId = its `id`)",
    "flight": "table `flights` (one flight leg per record, own `id`, `travelId`)",
    "carTrip": "table `car_trips` (one drive; own car, rental or lift)",
    "otherTransport": "table `other_transports` (train, bus, ferry, metro, tram, taxi, walk, bicycle, …)",
    "timeline": "table `expenses` with kind=\"activity\" — attractions, meals, tours (shown on the journey day by day)",
    "souvenir": "table `expenses` with kind=\"purchase\" — every purchase incl. visas and souvenirs",
    "photo": "table `photos` (uploaded files). NAS library frames (`lib:*` ids) are read-only pointers: only their coordinates and travel can change, and not through the AI editor",
    "summary": "`travels.data.summary` — factual write-up; numbers come from the server's computed metrics",
    "plan": "`travels.data.plan` — the scratchpad (brudnopis) of free blocks: text, callouts, day lists, pasted tables, checklists, maps, images",
    "planView": "`travels.data.planView` — the generated plan shown in the travel's Plan tab: party, overview, tips",
    "planDay": "`travels.data.planView.modules.days[]` — one day of the plan (title, base, summary); its items are planItem",
    "planItem": "`travels.data.planView.modules.days[].items[]` — one point of a plan day (transport, sight, activity, stay, free time, note)",
    "planBooking": "`travels.data.planView.modules.bookings.items[]` — something to book or buy before the trip; drives the 'Do kupienia' reminders",
    "document": "table `documents` (encrypted) — passports, ID cards, visas, insurance; drives document reminders",
    "reminder": "computed list of reminders; only the person's decision per reminder is stored (`reminder_states`)",
    "reminderSettings": "`reminder_prefs` — which reminders, how early, quiet hours, channels",
    "poolItem": "`change_items` — a proposal waiting on the 'Do zatwierdzenia' page (from e-mail or a postponed draft)",
    "libraryItem": "`library_items` — a pointer to a photo or video on the NAS or in Immich (the file itself is never changed)",
    "recording": "`recordings` — a day-long GPS recording from the phone (Rejestrator)",
    "recordingNote": "`recordings.data.notes[]` — a voice or text note taken during a recording",
    "tripPlan": "`travel_plans` — a trip proposal from the plan generator (Generator planów)",
    "instance": "`app_settings` instance_* — installation-wide settings: main currency, home time zone, language, backups",
}

APP_RULES = """
═══ APPLICATION MODEL — how Travels 2.0 is shaped (authoritative) ═══
Records and storage:
{storage}

Relationships and invariants (the forms enforce these — keep them true):
- Every record belongs to exactly one travel (travelId). A travel's startDate–endDate must cover every record's dates;
  when you add records outside that range, also update the travel's dates.
- visitedCities[{{country, city, dates[]}}] lists every city where the travellers slept or spent time, with the local dates
  spent there; countries[] are the countries of those cities (Polish names, e.g. "Włochy"). Keep both consistent with
  stays, transports and activities you create.
- One real-world thing = one record. Never duplicate an existing record (check ids, names, dates and times in the
  database context) — update it instead. A return trip is two transport records.
- An activity may point at the transport(s) it paid for: linkedTransports[{{id, type(flight|car_trip|other), label}}] with
  sharedCost=true when the activity's price is the transport's price (e.g. a tour including the bus) — then the transport
  itself carries no price, so costs are never counted twice.
- A stay is booked checkIn/checkOut; actualCheckIn/actualCheckOut only when the real time differed.
- Coordinates are always [lat, lng] as a number array (never a string, never [lng, lat]).
- Dates are YYYY-MM-DD; date-times YYYY-MM-DDTHH:MM (local wall-clock at the place, never UTC, never converted).
  Camera photos from the NAS library carry Polish time (Europe/Warsaw) all year — that is the only exception, the
  server handles it.
- Prices: price (number) + currency (ISO code). pricePln, currencyConversion(s), duration of flights, timezones,
  distance from GPX, thumbnails and every field marked [server] below are computed by the server — never send them.
- Transport type is an English slug from the transportTypes list (train, bus, ferry, metro, tram, taxi, walk, bicycle,
  scooter, cable_car, tuk-tuk, mixed, other). Flights and car drives have their own sections, not otherTransport.
- Option fields must use one of the listed values exactly (Polish labels as written, same case). If nothing fits use
  the list's "Inne"/"other" value instead of inventing a new one.
- Long text fields (description, notes, narrative) may be Markdown.
- Files: ticketUrls / photos / attachments / imagePath / gpxUrl are filled by the server from attachments — reference
  attachments through attachmentIds, never invent URLs.
""".strip()


@lru_cache(maxsize=1)
def schema() -> Dict[str, Any]:
    try:
        return json.loads(_SCHEMA_PATH.read_text(encoding="utf-8"))
    except Exception:  # pragma: no cover - a missing file must not break AI features
        return {"sections": {}, "enums": {}}


def sections() -> Dict[str, Any]:
    return schema().get("sections", {})


def enums() -> Dict[str, Any]:
    return schema().get("enums", {})


def _field_line(f: Dict[str, Any], indent: str = "  ") -> List[str]:
    bits = [f["kind"]]
    if f.get("options"):
        bits.append("one of: " + " | ".join(map(str, f["options"])))
    if f.get("onlyWhen"):
        bits.append(f"only when {f['onlyWhen']}")
    if f.get("hint"):
        bits.append(f"hint: {f['hint']}")
    tag = " [server]" if f.get("derived") else ""
    lines = [f"{indent}- {f['key']}{tag} — {f['label']} ({'; '.join(bits)})"]
    for sub in f.get("itemFields") or []:
        lines += _field_line(sub, indent + "    ")
    return lines


def field_catalogue(only: Optional[Iterable[str]] = None) -> str:
    """Every field of every (or the given) section, exactly as the forms know them."""
    wanted = set(only) if only else None
    out = ["═══ FIELD CATALOGUE — generated from the app's own form descriptors (authoritative keys and option lists) ═══"]
    for name, sec in sections().items():
        if wanted and name not in wanted:
            continue
        out.append(f"section \"{name}\" — {sec.get('label', name)} · stored in {STORAGE.get(name, '?')}")
        for f in sec.get("fields", []):
            out += _field_line(f)
    e = enums()
    if e:
        out.append("enums:")
        for key in ("currencies", "activityCategories", "purchaseCategories", "paymentMethods", "transportTypes"):
            if e.get(key):
                out.append(f"  {key}: {', '.join(map(str, e[key]))}")
    return "\n".join(out)


def app_context(only: Optional[Iterable[str]] = None) -> str:
    """Rules + catalogue, ready to append to a system prompt."""
    wanted = set(only) if only else None
    storage = "\n".join(f"- {k}: {v}" for k, v in STORAGE.items() if not wanted or k in wanted)
    return APP_RULES.format(storage=storage) + "\n\n" + field_catalogue(only)


# ── normalisation of AI output ────────────────────────────────────────────────

_PL_TRANSPORT = {
    "pociąg": "train", "pociag": "train", "kolej": "train", "autobus": "bus", "prom": "ferry",
    "tramwaj": "tram", "taksówka": "taxi", "taksowka": "taxi", "pieszo": "walk", "spacer": "walk",
    "rower": "bicycle", "hulajnoga": "scooter", "skuter": "scooter", "kolejka": "cable_car",
    "kolejka linowa": "cable_car", "gondola": "cable_car", "mieszany": "mixed", "inne": "other",
    "tuk tuk": "tuk-tuk", "tuktuk": "tuk-tuk", "cable car": "cable_car", "boat": "ferry", "statek": "ferry",
}

# legacy lowercase expense categories that older data and prompts used
_ACTIVITY_ALIASES = {
    "atrakcje": "Atrakcja", "atrakcja": "Atrakcja", "zabytek": "Atrakcja", "jedzenie": "Restauracja",
    "restauracje": "Restauracja", "kawiarnia": "Restauracja", "natura": "Natura", "sport": "Sport",
    "kultura": "Kultura", "rozrywka": "Kultura", "muzea": "Muzeum", "wycieczki": "Wycieczka", "inne": "Inne",
}
_PURCHASE_ALIASES = {
    "magnes": "Magnesy", "pocztówka": "Pocztówki", "pocztowka": "Pocztówki", "figurka": "Figurki",
    "tkanina": "Tkaniny", "akcesorium": "Akcesoria", "pluszaki": "Pluszak", "koszulki": "Koszulka",
    "breloki": "Brelok", "esta": "Wiza", "eta": "Wiza", "visa": "Wiza", "wizy": "Wiza",
}


def _canon(value: Any, options: List[str], aliases: Optional[Dict[str, str]] = None) -> Tuple[Any, bool]:
    if not isinstance(value, str) or not options:
        return value, True
    if value in options:
        return value, True
    low = value.strip().lower()
    for o in options:
        if o.lower() == low:
            return o, True
    if aliases and low in aliases and aliases[low] in options:
        return aliases[low], True
    return value, False


def _fields(section: str) -> Dict[str, Dict[str, Any]]:
    out: Dict[str, Dict[str, Any]] = {}
    for f in sections().get(section, {}).get("fields", []):
        out[f["key"]] = f
    return out


# server-only values that a model must never write (others marked [server] — duration, timezone,
# distance — are recomputed anyway, but a model's value is a useful fallback, so they stay)
_NEVER_FROM_AI = {"pricePln", "currencyConversion", "currencyConversions", "thumbnailPath", "coverThumbnail",
                  "linkedAttractionPrice", "linkedAttractionCurrency", "linkedAttractionName", "gpxStats"}

_ALWAYS_OK = {"id", "travelId", "kind", "attachmentIds", "attachments", "photos", "ticketUrls", "linkedTransports",
              "sharedCost", "actualCheckIn", "actualCheckOut", "summary", "plan", "coverImage", "from", "to",
              "fromTimezone", "toTimezone", "gpxTransportType", "mediaType", "source"}


def normalize_record(section: str, data: Dict[str, Any]) -> Tuple[Dict[str, Any], List[str]]:
    """Canonical enums, no server-derived fields, warnings for anything off-schema."""
    if not isinstance(data, dict):
        return data, []
    d = dict(data)
    warnings: List[str] = []
    fields = _fields(section)
    if not fields:
        return d, warnings
    e = enums()

    if section == "souvenir":
        # the purchase's category used to be called "type" in prompts — the app reads `category`
        if d.get("type") and not d.get("category"):
            d["category"] = d.pop("type")
        elif "type" in d and d.get("category"):
            d.pop("type")
    if section == "otherTransport" and isinstance(d.get("type"), str):
        low = d["type"].strip().lower()
        d["type"] = _PL_TRANSPORT.get(low, low)

    for key, f in fields.items():
        top = key.split(".")[0]
        if key in _NEVER_FROM_AI:
            d.pop(key, None)
            continue
        if "." in key:
            parent, child = key.split(".", 1)
            node = d.get(parent)
            if isinstance(node, dict) and f.get("options") and child in node:
                node[child], ok = _canon(node[child], f["options"])
            continue
        if top in d and f.get("options") and d[top] not in (None, ""):
            aliases = None
            if f["key"] == "category":
                aliases = _PURCHASE_ALIASES if section == "souvenir" else _ACTIVITY_ALIASES
            new, ok = _canon(d[top], f["options"], aliases)
            if not ok:
                fallback = next((o for o in f["options"] if str(o).lower() in ("inne", "other")), None)
                warnings.append(f"{section}.{top}: „{d[top]}” spoza listy — zapisano „{fallback or new}”")
                new = fallback or new
            d[top] = new

    # currencies are free-form ISO codes, but always upper-case
    for k in ("currency", "tripCurrency", "fuelCurrency"):
        if isinstance(d.get(k), str):
            d[k] = d[k].strip().upper()[:3]
    pm = fields.get("paymentMethod")
    if pm is None and section in ("timeline", "souvenir") and isinstance(d.get("paymentMethod"), str):
        d["paymentMethod"], _ = _canon(d["paymentMethod"], e.get("paymentMethods") or [])

    known = {k.split(".")[0] for k in fields} | _ALWAYS_OK
    unknown = sorted(k for k in d if k not in known)
    if unknown:
        warnings.append(f"{section}: pola spoza schematu aplikacji: {', '.join(unknown)}")
    return d, warnings
