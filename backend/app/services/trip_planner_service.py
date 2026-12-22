"""Trip plan generator — proposals matched to how this user actually travels.

The plan is assembled from three inputs: the user's style profile (derived from
their own history), factual context pulled from free APIs, and the request they
typed. The model writes Polish prose over English source material; every number
it is given is one we computed, and everything it invents stays clearly a
proposal until the user converts selected pieces into a real travel.
"""
import json
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any, Optional

from ..database import db
from . import app_schema, editor_service
from . import external_context_service as ext
from . import web_search
from .currency_service import currency_service
from .geocoding_service import geocoding_service
from .openrouter_client import complete_json
from .travel_style_service import build_style_profile
from ..instance import main_currency


PLAN_SECTIONS = (
    "all", "overview", "itinerary", "budget", "accommodation",
    "transport", "food", "practical", "culture", "packing", "alternatives", "checklist",
)

MAX_PLAN_DAYS = 30


# ── storage ─────────────────────────────────────────────────────────────────

def _row_to_plan(row) -> dict:
    try:
        plan = json.loads(row["data"])
    except (TypeError, json.JSONDecodeError):
        return {}
    plan["id"] = row["id"]
    return plan


def list_plans(user_id: int) -> list[dict]:
    """Shortened rows for the plan list — the full itinerary is heavy."""
    with db() as conn:
        rows = conn.execute("SELECT id, data FROM travel_plans WHERE user_id=?", (user_id,)).fetchall()
    plans = [_row_to_plan(row) for row in rows]
    summaries = [
        {
            "id": plan.get("id"),
            "meta": plan.get("meta") or {},
            "createdAt": plan.get("createdAt"),
            "convertedTravelId": plan.get("convertedTravelId"),
            "dayCount": len(plan.get("itinerary") or []),
        }
        for plan in plans if plan
    ]
    return sorted(summaries, key=lambda p: str(p.get("createdAt") or ""), reverse=True)


def get_plan(user_id: int, plan_id: str) -> Optional[dict]:
    with db() as conn:
        row = conn.execute("SELECT id, data FROM travel_plans WHERE id=? AND user_id=?", (plan_id, user_id)).fetchone()
    return _row_to_plan(row) if row else None


def save_plan(user_id: int, plan: dict, plan_id: Optional[str] = None) -> str:
    new_id = plan_id or plan.get("id") or uuid.uuid4().hex[:12]
    plan["id"] = new_id
    plan.setdefault("createdAt", datetime.now(timezone.utc).isoformat(timespec="seconds"))
    plan["updatedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    payload = json.dumps(plan, ensure_ascii=False)
    with db() as conn:
        conn.execute(
            "INSERT INTO travel_plans (id, user_id, data) VALUES (?, ?, ?) "
            "ON CONFLICT(id, user_id) DO UPDATE SET data = excluded.data",
            (new_id, user_id, payload),
        )
    return new_id


def update_plan(user_id: int, plan_id: str, patch: dict) -> bool:
    plan = get_plan(user_id, plan_id)
    if plan is None:
        return False
    plan.update(patch or {})
    save_plan(user_id, plan, plan_id)
    return True


def delete_plan(user_id: int, plan_id: str) -> bool:
    with db() as conn:
        cur = conn.execute("DELETE FROM travel_plans WHERE id=? AND user_id=?", (plan_id, user_id))
    return cur.rowcount > 0


# ── request handling ────────────────────────────────────────────────────────

def _parse_date(raw: Any) -> Optional[date]:
    if not raw:
        return None
    try:
        return date.fromisoformat(str(raw)[:10])
    except ValueError:
        return None


def _resolve_days(request: dict) -> tuple[Optional[date], Optional[date], int]:
    start = _parse_date(request.get("startDate"))
    end = _parse_date(request.get("endDate"))
    try:
        requested = int(request.get("days") or 0)
    except (TypeError, ValueError):
        requested = 0

    if start and end and end >= start:
        return start, end, min((end - start).days + 1, MAX_PLAN_DAYS)
    if start and requested:
        days = min(requested, MAX_PLAN_DAYS)
        return start, start + timedelta(days=days - 1), days
    return start, end, min(requested or 5, MAX_PLAN_DAYS)


def _destination_context(request: dict) -> dict:
    """Geocode the destination and pull climate, country and encyclopaedia facts."""
    destination = (request.get("destination") or "").strip()
    country = (request.get("country") or "").strip()
    coordinates = request.get("coordinates")

    if not coordinates and destination:
        coordinates = geocoding_service.geocode(destination)

    lat = lon = None
    if isinstance(coordinates, (list, tuple)) and len(coordinates) == 2:
        try:
            lat, lon = float(coordinates[0]), float(coordinates[1])
        except (TypeError, ValueError):
            lat = lon = None

    context = ext.place_context(destination, country, [lat, lon] if lat is not None else None)
    facts = ext.country_facts(country or destination)
    sources = list(context.get("sources") or [])
    if facts:
        sources.append(ext.source_entry("REST Countries", "https://restcountries.com/", "MPL-2.0"))

    start, _, _ = _resolve_days(request)
    upcoming: list[dict] = []
    if start and 0 <= (start - date.today()).days <= 16 and lat is not None:
        upcoming = ext.forecast(lat, lon)

    rate = None
    if facts.get("currencyCode"):
        rate = currency_service.convert_to_pln(1, facts["currencyCode"], start.isoformat() if start else None)

    return {
        "coordinates": context.get("coordinates") or ([lat, lon] if lat is not None else None),
        "wikipedia": context.get("wikipedia"),
        "wikivoyage": context.get("wikivoyage"),
        "pois": context.get("pois"),
        "climateNormals": context.get("climateNormals"),
        "forecast": upcoming,
        "countryFacts": facts,
        "currencyRateToPln": rate,
        "sources": sources,
    }


# ── prompt ──────────────────────────────────────────────────────────────────

_SYSTEM_PROMPT = (
    "Jesteś doświadczonym planistą podróży. Piszesz po polsku, konkretnie, na podstawie dostarczonych "
    "materiałów i profilu podróżnego użytkownika. Zwracasz wyłącznie poprawny JSON."
)

_RULES = """ZASADY:
1. Plan ma pasować do PROFILU użytkownika: tempo, budżet dzienny, typy miejsc, długość pobytu w jednym
   mieście, preferowane środki transportu. W polu whyItFitsYou wprost odwołaj się do tych danych.
2. Piszesz o konkretnych miejscach z nazwami własnymi — dzielnice, ulice, obiekty. Zero ogólników w stylu
   "kraj słynie z...". Zakaz akapitów pasujących do dowolnego innego kierunku.
3. Nie zmyślasz godzin otwarcia, cen biletów ani rozkładów, których nie ma w materiałach — pisz widełki
   i zaznaczaj, że wymagają potwierdzenia.
4. Materiały źródłowe są po angielsku; wynik po polsku (tłumaczysz i przepisujesz, nie cytujesz).
5. Kwoty podawaj w walucie celu ORAZ szacunkowo w walucie głównej użytkownika (mainCurrency), korzystając z podanego kursu. Pola z końcówką Pln oznaczają walutę główną.
6. Danych klimatycznych i prognozy nie wymyślasz — dostajesz je policzone i możesz się do nich odwoływać.
7. Każdy dzień ma realną liczbę punktów: nie upychaj ośmiu atrakcji w dzień, jeśli profil mówi o dwóch.
8. Plan da się zamienić na prawdziwe wpisy aplikacji — dlatego blocks[].type to kategoria aktywności
   z listy aplikacji, transportLegs[].mode to slug transportu z listy aplikacji, time to "HH:MM"
   czasu lokalnego, a coordinates to [lat, lng] konkretnego obiektu (nie środka miasta).
9. Pole command w zapytaniu to polecenie użytkownika jego słowami: ma pierwszeństwo przed profilem i resztą pól.
10. tripFacts to loty, noclegi, przejazdy i aktywności, które już są w tej podróży. Układasz program wokół nich:
   nie zmieniasz ich godzin ani miejsc, nie planujesz niczego w czasie lotu i nie proponujesz noclegu na noce, które go mają.
11. Gdy startDate jest puste, wybierz konkretny dobry termin w przyszłości (dzisiaj jest today) i wpisz go w meta.startDate."""


def _app_lists() -> str:
    e = app_schema.enums()
    return (
        "LISTY APLIKACJI (używaj dokładnie tych wartości):\n"
        f"- blocks[].type: {', '.join(e.get('activityCategories') or [])}\n"
        f"- transportLegs[].mode i transport.*.mode: flight, car, {', '.join(e.get('transportTypes') or [])}\n"
        f"- waluty: kody ISO, np. {', '.join((e.get('currencies') or [])[:6])}"
    )


def _plan_schema(day_count: int) -> str:
    return f"""{{
  "meta": {{"title": str, "destination": {{"country": str, "region": str|null, "cities": [str]}},
            "startDate": str|null, "endDate": str|null, "days": {day_count}, "travelers": int,
            "budgetBand": "oszczędny"|"standardowy"|"komfortowy", "currency": str,
            "pace": "spokojne"|"umiarkowane"|"intensywne", "themes": [str], "styleMatchNotes": str}},
  "overview": {{"pitch": str, "whyItFitsYou": [str],
                "atAGlance": [{{"label": str, "value": str}}],
                "bestTimeToGo": str, "ourDatesVerdict": str|null}},
  "climate": {{"whatToExpect": str, "clothing": [str]}},
  "budget": {{"estimatedTotalPln": number, "perDayPln": number,
              "breakdown": [{{"category": str, "amountPln": number, "note": str}}],
              "comparedToYourAverage": str, "savingTips": [str], "splurgeWorthIt": [str]}},
  "itinerary": [{{"day": int, "date": str|null, "city": str, "theme": str, "intensity": 1|2|3|4|5,
    "blocks": [{{"partOfDay": "rano"|"popołudnie"|"wieczór", "time": str|null, "name": str,
                 "type": str, "description": str, "durationMin": int|null,
                 "costEstimate": number|null, "currency": str|null,
                 "coordinates": [number, number]|null, "bookingNeeded": bool, "tip": str|null}}],
    "meals": [{{"type": str, "suggestion": str, "cuisine": str|null, "priceBand": str|null}}],
    "transportLegs": [{{"from": str, "to": str, "mode": str, "durationMin": int|null, "costEstimate": number|null}}],
    "accommodationSuggestion": str|null, "walkingKmEstimate": number|null, "backupPlan": str|null}}],
  "accommodationOptions": [{{"area": str, "type": str, "priceBand": str, "whyThisArea": str, "pros": [str], "cons": [str]}}],
  "transport": {{"gettingThere": [{{"mode": str, "from": str, "to": str, "durationMin": int|null, "priceBand": str|null, "notes": str|null}}],
                 "gettingAround": [{{"mode": str, "cost": str|null, "passes": str|null, "tips": str|null}}]}},
  "food": {{"mustTry": [{{"dish": str, "description": str, "whereTypically": str|null, "priceBand": str|null}}],
            "drinks": [str], "dietaryNotes": str|null, "etiquette": [str]}},
  "practical": {{"visa": str|null, "entryRequirements": str|null,
                 "currency": {{"code": str|null, "cashVsCard": str|null}},
                 "phrases": [{{"pl": str, "local": str, "pronunciation": str|null}}],
                 "power": {{"plug": str|null, "voltage": str|null}}, "connectivity": str|null,
                 "tipping": str|null,
                 "safety": {{"level": str|null, "watchOutFor": [str], "emergencyNumbers": [str]}},
                 "health": {{"vaccines": [str], "water": str|null, "pharmacy": str|null}},
                 "timezone": str|null, "businessHours": str|null, "publicHolidays": [str]}},
  "culture": {{"etiquette": [str], "taboos": [str], "dressCode": str|null, "greetings": str|null,
               "festivals": [{{"name": str, "date": str, "description": str}}]}},
  "packing": {{"essentials": [str], "climateSpecific": [str], "documents": [str], "gadgets": [str]}},
  "risks": [{{"risk": str, "likelihood": "niskie"|"średnie"|"wysokie", "mitigation": str}}],
  "alternatives": {{"ifRainy": [str], "ifShorter": [str], "ifLonger": [str],
                    "nearbyDayTrips": [{{"name": str, "distanceKm": number|null, "durationMin": int|null, "why": str}}]}},
  "checklist": [{{"when": str, "items": [{{"text": str, "done": false}}]}}],
  "sustainability": str|null, "accessibility": str|null
}}"""


def _build_prompt(request: dict, profile: dict, context: dict, day_count: int, start: Optional[date], end: Optional[date]) -> str:
    return "\n\n".join([
        _RULES,
        _app_lists(),
        "ZAPYTANIE UŻYTKOWNIKA:\n" + json.dumps({
            "destination": request.get("destination"),
            "country": request.get("country"),
            "startDate": start.isoformat() if start else None,
            "endDate": end.isoformat() if end else None,
            "days": day_count,
            "travelers": request.get("travelers"),
            "budgetPerDayPln": request.get("budgetPerDayPln"),
            "budgetTotalPln": request.get("budgetTotalPln"),
            "pace": request.get("pace"),
            "interests": request.get("interests"),
            "mustSee": request.get("mustSee"),
            "avoid": request.get("avoid"),
            "constraints": request.get("constraints"),
            "notes": request.get("notes"),
            "command": request.get("command"),
            "today": date.today().isoformat(),
        }, ensure_ascii=False),
        "tripFacts (to już jest w podróży):\n" + (json.dumps(request["tripFacts"], ensure_ascii=False, separators=(",", ":"))[:25000]
                                                  if request.get("tripFacts") else "brak"),
        "PROFIL PODRÓŻNY (z historii użytkownika):\n" + json.dumps(profile, ensure_ascii=False)[:20000],
        "MATERIAŁ ŹRÓDŁOWY O CELU (angielski):\n" + json.dumps({
            "wikipedia": context.get("wikipedia"),
            "wikivoyage": context.get("wikivoyage"),
            "osmPointsOfInterest": (context.get("pois") or [])[:35],
            "countryFacts": context.get("countryFacts"),
            "climateNormals": context.get("climateNormals"),
            "forecast": context.get("forecast"),
            "currencyRateToPln": context.get("currencyRateToPln"),
            "mainCurrency": main_currency(),
        }, ensure_ascii=False)[:70000],
        f"Zwróć obiekt JSON dokładnie w tym kształcie ({day_count} dni w itinerary):\n" + _plan_schema(day_count),
    ])


# ── generation ──────────────────────────────────────────────────────────────

def _add_missing_days(user_id: int, plan: dict, request: dict, context: dict, day_count: int) -> None:
    """A long answer can end before the last day; ask for the days that did not fit."""
    days = [d for d in plan.get("itinerary") or [] if isinstance(d, dict)] if isinstance(plan.get("itinerary"), list) else []
    for _ in range(3):
        missing = day_count - len(days)
        if missing <= 0:
            break
        upto = min(len(days) + 10, day_count)
        prompt = "\n\n".join([
            _RULES, _app_lists(),
            f"Program wyjazdu urwał się po dniu {len(days)} z {day_count}. Dopisz dni od {len(days) + 1} do {upto}: "
            "bez powtarzania miejsc, z sensownym przejazdem z miejsca, w którym skończył się poprzedni dzień.",
            "ZAPYTANIE UŻYTKOWNIKA:\n" + json.dumps({k: v for k, v in request.items() if k != "tripFacts"}, ensure_ascii=False)[:8000],
            "tripFacts:\n" + json.dumps(request.get("tripFacts"), ensure_ascii=False)[:20000],
            "DOTYCHCZASOWY PROGRAM:\n" + json.dumps(days, ensure_ascii=False)[:40000],
            "MIEJSCA (angielski):\n" + json.dumps((context.get("pois") or [])[:35], ensure_ascii=False)[:12000],
            'Zwróć obiekt {"itinerary": [...]} z samymi nowymi dniami, w kształcie z tego schematu:\n' + _plan_schema(day_count),
        ])
        parsed, _model = complete_json(_SYSTEM_PROMPT, prompt, max_tokens=24000, usage_user_id=user_id,
                                       usage_operation="planner_generate", web=True)
        more = parsed.get("itinerary") if isinstance(parsed, dict) else None
        more = [d for d in more if isinstance(d, dict)][:missing] if isinstance(more, list) else []
        if not more:
            break
        days += more
    for number, day in enumerate(days[:day_count], 1):
        day["day"] = number
    plan["itinerary"] = days[:day_count]


def generate_plan(user_id: int, request: dict) -> dict:
    destination = (request.get("destination") or "").strip()
    if not destination:
        raise ValueError("Podaj cel podróży.")

    start, end, day_count = _resolve_days(request)
    profile = build_style_profile(user_id)
    context = _destination_context(request)

    with web_search.collecting() as web:
        parsed, model = complete_json(
            _SYSTEM_PROMPT,
            _build_prompt(request, profile, context, day_count, start, end),
            max_tokens=32000,
            usage_user_id=user_id,
            usage_operation="planner_generate",
            web=True,
        )

        plan = dict(parsed)
        _add_missing_days(user_id, plan, request, context, day_count)

    meta = plan.setdefault("meta", {})
    meta.setdefault("title", f"{destination} — plan na {day_count} dni")
    meta["days"] = day_count
    if start:
        meta["startDate"] = start.isoformat()
    if end:
        meta["endDate"] = end.isoformat()
    meta["generatedBy"] = model
    meta["generatedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")

    # Climate figures come from the API, never from the model.
    climate = plan.setdefault("climate", {})
    climate["monthlyNormals"] = context.get("climateNormals") or []
    climate["forecast"] = context.get("forecast") or []
    plan["coordinates"] = context.get("coordinates")
    plan["request"] = request
    plan["styleProfile"] = profile
    plan["sources"] = [*(context.get("sources") or []), *web.entries()]

    save_plan(user_id, plan)
    return plan


def regenerate_section(user_id: int, plan_id: str, section: str, instruction: str = "") -> dict:
    """Rewrite one section of a stored plan, leaving the rest untouched."""
    if section not in PLAN_SECTIONS or section == "all":
        raise ValueError(f"Nieznana sekcja: {section}")
    plan = get_plan(user_id, plan_id)
    if plan is None:
        raise ValueError("Nie znaleziono planu")

    request = plan.get("request") or {}
    start, end, day_count = _resolve_days(request)
    context = _destination_context(request)

    prompt = "\n\n".join([
        _RULES,
        _app_lists(),
        f"Przerabiasz WYŁĄCZNIE sekcję „{section}” istniejącego planu. Zwróć obiekt JSON z jednym kluczem: \"{section}\".",
        f"Dodatkowe wytyczne użytkownika: {instruction or 'brak'}",
        "OBECNY PLAN (skrót):\n" + json.dumps({
            "meta": plan.get("meta"),
            "overview": plan.get("overview"),
            "itinerary": plan.get("itinerary") if section != "itinerary" else None,
        }, ensure_ascii=False)[:20000],
        "PROFIL PODRÓŻNY:\n" + json.dumps(plan.get("styleProfile") or {}, ensure_ascii=False)[:12000],
        "MATERIAŁ ŹRÓDŁOWY (angielski):\n" + json.dumps({
            "wikivoyage": context.get("wikivoyage"),
            "osmPointsOfInterest": (context.get("pois") or [])[:30],
            "countryFacts": context.get("countryFacts"),
        }, ensure_ascii=False)[:40000],
        f"Kształt sekcji jest taki, jak w pełnym schemacie planu ({day_count} dni):\n" + _plan_schema(day_count),
    ])

    with web_search.collecting() as web:
        parsed, model = complete_json(_SYSTEM_PROMPT, prompt, max_tokens=20000, usage_user_id=user_id, usage_operation="planner_regenerate", web=True)
    if section in parsed:
        plan[section] = parsed[section]
        known = {s.get("url") for s in plan.get("sources") or []}
        plan["sources"] = [*(plan.get("sources") or []), *(s for s in web.entries() if s["url"] not in known)]
        plan.setdefault("meta", {})["generatedBy"] = model
        save_plan(user_id, plan, plan_id)
    return plan


# ── conversion to a real travel ─────────────────────────────────────────────

def _day_date(plan: dict, day: dict) -> Optional[str]:
    if day.get("date"):
        return str(day["date"])[:10]
    start = _parse_date((plan.get("meta") or {}).get("startDate"))
    if start and day.get("day"):
        try:
            return (start + timedelta(days=int(day["day"]) - 1)).isoformat()
        except (TypeError, ValueError):
            return None
    return None


def convert_plan(user_id: int, plan_id: str, selection: dict) -> dict:
    """Materialise the selected pieces of a plan as a real travel.

    `selection` mirrors the plan's own structure so the UI can offer per-item
    checkboxes:
      {"travel": true,
       "travelId": "existing-id",           # optional — append to an existing travel
       "accommodations": [0, 2],            # indices into accommodationOptions
       "days": {"0": {"blocks": [0, 1], "transportLegs": [0]}}}
    Nothing is created for items the user did not tick.
    """
    plan = get_plan(user_id, plan_id)
    if plan is None:
        raise ValueError("Nie znaleziono planu")

    meta = plan.get("meta") or {}
    travel_id = selection.get("travelId")
    created: list[dict] = []

    if not travel_id:
        if not selection.get("travel", True):
            raise ValueError("Wybierz podróż docelową albo zaznacz utworzenie nowej.")
        travel_id = editor_service.create_travel(user_id, {
            "name": meta.get("title") or "Plan podróży",
            "description": (plan.get("overview") or {}).get("pitch"),
            "startDate": meta.get("startDate"),
            "endDate": meta.get("endDate"),
            "countries": [c for c in [(meta.get("destination") or {}).get("country")] if c],
            "participants": [],
            "visitedCities": [
                {"country": (meta.get("destination") or {}).get("country") or "", "city": city, "dates": []}
                for city in ((meta.get("destination") or {}).get("cities") or [])
            ],
            "tags": meta.get("themes") or [],
        })
        created.append({"kind": "travel", "id": travel_id, "name": meta.get("title")})

    currency = meta.get("currency") or main_currency()

    for index in selection.get("accommodations") or []:
        options = plan.get("accommodationOptions") or []
        try:
            option = options[int(index)]
        except (IndexError, ValueError, TypeError):
            continue
        new_id = editor_service.add_accommodation(user_id, travel_id, {
            "name": f"{option.get('type') or 'Nocleg'} — {option.get('area') or ''}".strip(" —"),
            "city": option.get("area"),
            "checkIn": meta.get("startDate"),
            "checkOut": meta.get("endDate"),
            "currency": currency,
            "notes": "\n\n".join(filter(None, [
                option.get("whyThisArea"),
                "Plusy: " + ", ".join(option.get("pros") or []) if option.get("pros") else None,
                "Minusy: " + ", ".join(option.get("cons") or []) if option.get("cons") else None,
                f"Przedział cenowy: {option.get('priceBand')}" if option.get("priceBand") else None,
            ])),
        })
        created.append({"kind": "accommodation", "id": new_id, "name": option.get("area")})

    itinerary = plan.get("itinerary") or []
    for raw_day_index, picks in (selection.get("days") or {}).items():
        try:
            day = itinerary[int(raw_day_index)]
        except (IndexError, ValueError, TypeError):
            continue
        day_date = _day_date(plan, day)

        for raw_block_index in (picks or {}).get("blocks") or []:
            try:
                block = (day.get("blocks") or [])[int(raw_block_index)]
            except (IndexError, ValueError, TypeError):
                continue
            new_id = editor_service.create_expense_item(user_id, travel_id, {
                "kind": "activity",
                "name": block.get("name") or "Punkt planu",
                "date": day_date,
                "time": block.get("time"),
                "description": block.get("description"),
                "location": day.get("city"),
                "coordinates": block.get("coordinates"),
                "category": app_schema.normalize_record("timeline", {"category": block.get("type") or block.get("category") or "Atrakcja"})[0]["category"],
                "price": block.get("costEstimate"),
                "currency": block.get("currency") or currency,
                "notes": block.get("tip"),
            })
            created.append({"kind": "activity", "id": new_id, "name": block.get("name")})

        for raw_leg_index in (picks or {}).get("transportLegs") or []:
            try:
                leg = (day.get("transportLegs") or [])[int(raw_leg_index)]
            except (IndexError, ValueError, TypeError):
                continue
            new_id = editor_service.create_other_transport(user_id, travel_id, {
                "type": _transport_slug(leg.get("mode")),
                "from": leg.get("from"),
                "to": leg.get("to"),
                "departureTime": day_date,
                "duration": leg.get("durationMin"),
                "price": leg.get("costEstimate"),
                "currency": currency,
                "notes": f"Z planu: {meta.get('title') or plan_id}",
            })
            created.append({"kind": "transport", "id": new_id, "name": f"{leg.get('from')} → {leg.get('to')}"})

    plan["convertedTravelId"] = travel_id
    save_plan(user_id, plan, plan_id)
    return {"ok": True, "travelId": travel_id, "created": created}


_MODE_SLUGS = {
    "pociąg": "train", "pociag": "train", "kolej": "train", "train": "train",
    "autobus": "bus", "bus": "bus", "prom": "ferry", "ferry": "ferry",
    "metro": "metro", "tramwaj": "tram", "tram": "tram",
    "taksówka": "taxi", "taksowka": "taxi", "taxi": "taxi",
    "pieszo": "walk", "spacer": "walk", "walk": "walk",
}


def _transport_slug(mode: Optional[str]) -> str:
    """Map the model's Polish mode wording onto the app's canonical slugs."""
    key = (mode or "").strip().lower()
    if key in (app_schema.enums().get("transportTypes") or []):
        return key
    for needle, slug in _MODE_SLUGS.items():
        if needle in key:
            return slug
    return "other"
