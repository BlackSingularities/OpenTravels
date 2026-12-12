"""Travel summary: computed metrics + AI-written facts about the places visited.

Two halves that never mix:

* **Metrics** (`build_metrics`) are derived from the database on every request —
  costs, distances, nights per city, activity counts. They are never stored in
  the summary blob and never asked of the model; the model receives them as
  facts so it doesn't invent numbers.
* **Narrative and place descriptions** (`generate_summary`) are written by the
  model from real sources (Wikipedia / Wikivoyage / Open-Meteo / REST Countries)
  and stored under ``travels.data.summary``, where the user can edit them.

The editorial rule is deliberately strict: the text must be about the specific
cities and objects of *this* trip. Generic country filler is the failure mode
this feature exists to avoid.
"""
import json
from collections import defaultdict
from datetime import date, datetime, timezone
from typing import Any, Optional

from ..database import db
from . import external_context_service as ext
from .canonical import effective_checkin, effective_checkout, visited_cities
from .currency_service import currency_service
from .data_service import get_data_service
from .expense_aggregator import build_all_expenses
from .openrouter_client import complete_json
from .timeline_builder import build_timeline
from ..instance import main_currency


SUMMARY_SCOPES = ("all", "narrative", "places", "attractions", "climate", "culture", "practical")


# ── helpers ─────────────────────────────────────────────────────────────────

def _parse_date(raw: Any) -> Optional[date]:
    if not raw:
        return None
    try:
        return date.fromisoformat(str(raw)[:10])
    except ValueError:
        return None


def _coords(raw: Any) -> Optional[list]:
    if isinstance(raw, (list, tuple)) and len(raw) >= 2:
        try:
            return [float(raw[0]), float(raw[1])]
        except (TypeError, ValueError):
            return None
    if isinstance(raw, str) and "," in raw:
        parts = raw.split(",")
        try:
            return [float(parts[0]), float(parts[1])]
        except (TypeError, ValueError):
            return None
    return None


def _num(value: Any) -> float:
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def _day_span(start: Optional[date], end: Optional[date]) -> int:
    return (end - start).days + 1 if start and end and end >= start else 0


# ── metrics ─────────────────────────────────────────────────────────────────

def build_metrics(user_id: int, travel_id: str) -> Optional[dict]:
    """Everything about the trip that can be counted rather than written."""
    ds = get_data_service(user_id)
    travel = ds.get_travel_by_id(travel_id)
    if not travel:
        return None

    flights = ds.get_flights_by_travel_id(travel_id)
    car_trips = ds.get_car_trips_by_travel_id(travel_id)
    others = ds.get_other_transports_by_travel_id(travel_id)
    items = ds.get_expense_items_by_travel_id(travel_id)
    photos = ds.get_photos_by_travel_id(travel_id)
    accommodations = travel.get("accommodation") or []

    start, end = _parse_date(travel.get("startDate")), _parse_date(travel.get("endDate"))
    days = _day_span(start, end)

    expenses = build_all_expenses([travel], flights, car_trips, others, items)
    total_pln = round(sum(_num(e.get("amountPln")) for e in expenses), 2)

    by_category: dict[str, float] = defaultdict(float)
    by_source: dict[str, float] = defaultdict(float)
    by_day: dict[str, float] = defaultdict(float)
    by_currency: dict[str, float] = defaultdict(float)
    for expense in expenses:
        amount = _num(expense.get("amountPln"))
        by_category[expense.get("category") or "inne"] += amount
        by_source[expense.get("_source") or "inne"] += amount
        if expense.get("date"):
            by_day[str(expense["date"])[:10]] += amount
        by_currency[(expense.get("currency") or main_currency()).upper()] += _num(expense.get("amount"))

    timeline = build_timeline(travel, flights, car_trips, others, items)
    events_by_day: dict[str, int] = defaultdict(int)
    for event in timeline:
        day = str(event.get("date") or "")[:10]
        if day:
            events_by_day[day] += 1

    flight_km = sum(_num(f.get("distance")) for f in flights)
    car_km = sum(_num(c.get("distance")) for c in car_trips)
    other_km = sum(_num(t.get("distance") or (t.get("gpxStats") or {}).get("distanceKm")) for t in others)

    km_by_mode: dict[str, float] = defaultdict(float)
    km_by_mode["flight"] += flight_km
    km_by_mode["car"] += car_km
    for transport in others:
        km_by_mode[transport.get("type") or "other"] += _num(
            transport.get("distance") or (transport.get("gpxStats") or {}).get("distanceKm")
        )

    cities = _city_stats(travel, accommodations, items)

    activities = [i for i in items if i.get("kind") == "activity"]
    purchases = [i for i in items if i.get("kind") == "purchase"]

    daily_series = []
    if start and days:
        for offset in range(days):
            day = (start.toordinal() + offset)
            key = date.fromordinal(day).isoformat()
            daily_series.append({
                "date": key,
                "costPln": round(by_day.get(key, 0.0), 2),
                "events": events_by_day.get(key, 0),
            })

    return {
        "travelId": travel_id,
        "name": travel.get("name"),
        "startDate": travel.get("startDate"),
        "endDate": travel.get("endDate"),
        "days": days,
        "countries": travel.get("countries") or [],
        "participants": travel.get("participants") or [],
        "counts": {
            "cities": len(cities),
            "accommodations": len(accommodations),
            "nights": sum(c["nights"] for c in cities),
            "flights": len(flights),
            "carTrips": len(car_trips),
            "otherTransports": len(others),
            "activities": len(activities),
            "purchases": len(purchases),
            "photos": len(photos),
        },
        "distance": {
            "totalKm": round(flight_km + car_km + other_km, 1),
            "flightKm": round(flight_km, 1),
            "carKm": round(car_km, 1),
            "otherKm": round(other_km, 1),
            "byMode": [{"mode": mode, "km": round(km, 1)} for mode, km in sorted(km_by_mode.items(), key=lambda kv: -kv[1]) if km > 0],
        },
        "cost": {
            "totalPln": total_pln,
            "perDayPln": round(total_pln / days, 2) if days else None,
            "perPersonPln": round(total_pln / len(travel.get("participants") or [1]), 2) if travel.get("participants") else None,
            "byCategory": [{"category": k, "amountPln": round(v, 2)} for k, v in sorted(by_category.items(), key=lambda kv: -kv[1])],
            "bySource": [{"source": k, "amountPln": round(v, 2)} for k, v in sorted(by_source.items(), key=lambda kv: -kv[1])],
            "byCurrency": [{"currency": k, "amount": round(v, 2)} for k, v in sorted(by_currency.items(), key=lambda kv: -kv[1])],
            "mostExpensiveDay": max(daily_series, key=lambda d: d["costPln"], default=None) if daily_series else None,
        },
        "daily": daily_series,
        "cities": cities,
        "activities": [
            {
                "id": a.get("id"),
                "name": a.get("name"),
                "date": a.get("date"),
                "city": a.get("location"),
                "category": a.get("category"),
                "subcategory": a.get("subcategory"),
                "coordinates": _coords(a.get("coordinates")),
            }
            for a in sorted(activities, key=lambda a: str(a.get("date") or ""))
        ],
        "exchangeRates": {
            currency: currency_service.convert_to_pln(1, currency, travel.get("startDate"))
            for currency in by_currency
            if currency != main_currency()
        },
    }


def _city_stats(travel: dict, accommodations: list, items: list) -> list[dict]:
    """One row per city, merging `visitedCities`, accommodations and activities.

    A city can appear in any of the three, and users don't always fill in
    `visitedCities`; taking the union means the summary covers everywhere the
    trip actually went.
    """
    rows: dict[str, dict] = {}

    def touch(name: str, country: Optional[str] = None) -> dict:
        key = (name or "").strip().casefold()
        if not key:
            return {}
        row = rows.setdefault(key, {
            "city": name.strip(), "country": country or "", "nights": 0,
            "accommodations": [], "activities": 0, "coordinates": None, "dates": [],
        })
        if country and not row["country"]:
            row["country"] = country
        return row

    for entry in visited_cities(travel):
        row = touch(entry.get("city") or "", entry.get("country"))
        if row:
            row["dates"] = sorted(set(row["dates"]) | set(entry.get("dates") or []))

    for acc in accommodations:
        row = touch(acc.get("city") or "", acc.get("country"))
        if not row:
            continue
        row["accommodations"].append(acc.get("name"))
        check_in, check_out = _parse_date(effective_checkin(acc)), _parse_date(effective_checkout(acc))
        if check_in and check_out and check_out > check_in:
            row["nights"] += (check_out - check_in).days
        if not row["coordinates"]:
            row["coordinates"] = _coords(acc.get("coordinates"))

    for item in items:
        if item.get("kind") != "activity":
            continue
        row = touch(item.get("location") or "", item.get("country"))
        if not row:
            continue
        row["activities"] += 1
        if not row["coordinates"]:
            row["coordinates"] = _coords(item.get("coordinates"))

    return sorted(rows.values(), key=lambda r: (-r["nights"], -r["activities"], r["city"]))


# ── persistence ─────────────────────────────────────────────────────────────

def get_summary(user_id: int, travel_id: str) -> dict:
    ds = get_data_service(user_id)
    travel = ds.get_travel_by_id(travel_id)
    return (travel or {}).get("summary") or {}


def save_summary(user_id: int, travel_id: str, patch: dict) -> bool:
    """Shallow-merge a patch into ``travels.data.summary``.

    Shallow on purpose: the editor sends whole sections (`places`, `climate`,
    `practical`), and a deep merge would make deleting a list entry impossible.
    """
    with db() as conn:
        row = conn.execute("SELECT data FROM travels WHERE id=? AND user_id=?", (travel_id, user_id)).fetchone()
        if not row:
            return False
        travel = json.loads(row[0])
        summary = travel.get("summary") or {}
        summary.update(patch or {})
        summary["editedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        travel["summary"] = summary
        conn.execute("UPDATE travels SET data=? WHERE id=? AND user_id=?", (json.dumps(travel, ensure_ascii=False), travel_id, user_id))
    return True


# ── generation ──────────────────────────────────────────────────────────────

_SYSTEM_PROMPT = (
    "Jesteś redaktorem przewodnika. Piszesz po polsku, rzeczowo i konkretnie, wyłącznie na podstawie "
    "dostarczonych źródeł i danych. Zwracasz wyłącznie poprawny JSON."
)

_EDITORIAL_RULES = """ZASADY REDAKCYJNE (twarde):
1. Piszesz o KONKRETNYCH miastach i obiektach z tej podróży — nie o kraju w ogólności.
2. ZAKAZ zdań typu "Włochy to kraj...", "We Włoszech warto...", "Japonia słynie z...". Zakaz akapitów,
   które pasowałyby do dowolnej innej podróży do tego kraju.
3. Każdy opis miasta zawiera nazwy własne: dzielnice, ulice, place, obiekty, rzeki, wzgórza — oraz
   konkretne fakty: daty powstania, funkcja, skala, dlaczego to istotne.
4. Nie zmyślasz. Jeśli źródła nie zawierają faktów o danym miejscu, zwracasz null zamiast lać wodę.
5. Nie podajesz ocen w skali ani opinii ("piękne", "warto", "niesamowite"). Piszesz, czym coś jest.
6. Nie wymyślasz liczb — statystyki podróży dostajesz policzone i możesz się do nich odwoływać.
7. Materiały źródłowe są po angielsku. Wynik ma być po polsku — tłumaczysz i przepisujesz, nie cytujesz."""


def _places_schema() -> str:
    return """{"places": [{
  "city": str, "country": str, "region": str|null,
  "intro": str,        // czym to miasto JEST: skala, funkcja, położenie, charakter zabudowy (2-4 zdania)
  "history": str|null, // oś czasu: założenie, kluczowe okresy, co z nich zostało widoczne
  "layout": str|null,  // układ miasta i dzielnice z nazwami — co gdzie leży
  "rhythm": str|null,  // jak miasto funkcjonuje: godziny, sezonowość, natężenie ruchu turystycznego
  "gettingAround": str|null, // transport lokalny: linie, bilety, specyfika
  "landmarks": [{"name": str, "type": str, "whatItIs": str, "builtWhen": str|null, "whyItMatters": str, "visitedByUs": bool}],
  "localFood": [{"dish": str, "description": str, "whereFrom": str|null}],
  "nearby": [{"name": str, "distanceKm": number|null, "whatItIs": str}],
  "facts": [str]       // konkretne ciekawostki z liczbami lub datami
}]}"""


def _rest_schema() -> str:
    return """{
  "headline": str, "lead": str,
  "narrative": str,        // Markdown: przebieg wyjazdu etap po etapie, oparty na trasie i wydarzeniach
  "phases": [{"label": str, "dateFrom": str, "dateTo": str, "description": str}],
  "route": [{"order": int, "city": str, "country": str, "arrival": str|null, "departure": str|null, "nights": int, "transportIn": str|null, "whatWasDone": [str]}],
  "attractions": [{"expenseItemId": str|null, "name": str, "city": str|null, "whatItIs": str, "history": str|null, "whatToSee": [str], "practical": {"opening": str|null, "tickets": str|null, "howLong": str|null, "tips": [str]}, "facts": [str]}],
  "seasonContext": str|null,
  "culture": {"languageNotes": str|null, "etiquette": [str], "customs": [str], "religion": str|null, "artAndArchitecture": str|null, "musicAndFilm": str|null},
  "events": [{"name": str, "when": str, "city": str|null, "description": str, "happenedDuringTrip": bool}],
  "context": {"economy": str|null, "dailyLife": str|null, "recentHistory": str|null},
  "practical": {"currency": {"code": str|null, "notes": str|null}, "payments": str|null, "language": str|null, "connectivity": str|null, "power": {"plug": str|null, "voltage": str|null}, "transportBetweenCities": [str], "openingHours": str|null, "tipping": str|null, "safetyNotes": str|null, "healthNotes": str|null, "timezone": str|null, "entryRules": str|null},
  "glossary": [{"term": str, "meaning": str}]
}"""


def _place_context_payload(city: dict, country_fallback: str) -> dict:
    context = ext.place_context(
        city["city"],
        city.get("country") or country_fallback,
        city.get("coordinates"),
    )
    return context


def _generate_places(metrics: dict, travel: dict, only_city: Optional[str] = None) -> tuple[list[dict], list[dict], Optional[str]]:
    """One model call per city — keeps each response inside the token budget and
    makes "regenerate just this city" possible."""
    country_fallback = (metrics.get("countries") or [""])[0]
    activities_by_city: dict[str, list[str]] = defaultdict(list)
    for activity in metrics.get("activities") or []:
        activities_by_city[(activity.get("city") or "").casefold()].append(activity.get("name") or "")

    places: list[dict] = []
    sources: list[dict] = []
    model_used: Optional[str] = None

    for city in metrics.get("cities") or []:
        if only_city and city["city"].casefold() != only_city.casefold():
            continue
        context = _place_context_payload(city, country_fallback)
        sources.extend(context.get("sources") or [])
        visited = [name for name in activities_by_city.get(city["city"].casefold(), []) if name]

        prompt = "\n\n".join([
            _EDITORIAL_RULES,
            f"Miasto: {city['city']} ({city.get('country') or country_fallback}).",
            f"Pobyt: {city.get('nights', 0)} nocy, {city.get('activities', 0)} zapisanych aktywności.",
            f"Obiekty, które faktycznie odwiedziliśmy (oznacz je visitedByUs=true): {json.dumps(visited, ensure_ascii=False)}",
            "Materiał źródłowy (angielski):\n" + json.dumps({
                "wikipedia": context.get("wikipedia"),
                "wikivoyage": context.get("wikivoyage"),
                "osmPointsOfInterest": (context.get("pois") or [])[:25],
            }, ensure_ascii=False)[:60000],
            "Zwróć obiekt JSON dokładnie w tym kształcie (jedno miasto, lista jednoelementowa):\n" + _places_schema(),
        ])

        parsed, model_used = complete_json(_SYSTEM_PROMPT, prompt, max_tokens=16000, usage_user_id=user_id, usage_operation="summary_generate")
        for place in parsed.get("places") or []:
            place.setdefault("city", city["city"])
            place.setdefault("country", city.get("country") or country_fallback)
            place["coordinates"] = context.get("coordinates")
            place["daysHere"] = city.get("nights", 0)
            place["nights"] = city.get("nights", 0)
            place["sources"] = context.get("sources") or []
            places.append(place)

    return places, sources, model_used


def _generate_climate(metrics: dict, travel: dict) -> tuple[dict, list[dict]]:
    """Climate is data, not prose — normals and the trip's actual weather from Open-Meteo."""
    by_city = []
    sources: list[dict] = []
    start, end = travel.get("startDate"), travel.get("endDate")
    for city in (metrics.get("cities") or [])[:6]:
        coordinates = city.get("coordinates")
        if not coordinates:
            summary = ext.wiki_summary(city["city"])
            if summary.get("lat") is not None:
                coordinates = [summary["lat"], summary["lon"]]
        if not coordinates:
            continue
        lat, lon = coordinates[0], coordinates[1]
        normals = ext.climate_normals(lat, lon)
        actual = ext.weather_for_dates(lat, lon, start, end) if start and end else []
        if normals or actual:
            by_city.append({
                "city": city["city"],
                "coordinates": [lat, lon],
                "monthlyNormals": normals,
                "actualDuringTrip": actual,
            })
    if by_city:
        sources.append(ext.source_entry("Open-Meteo", "https://open-meteo.com/", "CC BY 4.0"))
    return {
        "periodLabel": f"{start} – {end}" if start and end else None,
        "byCity": by_city,
    }, sources


def generate_summary(user_id: int, travel_id: str, scope: str = "all", city: Optional[str] = None) -> dict:
    """Produce a summary (or one section of it) without saving it.

    The caller reviews the result and PUTs it back, so a bad generation never
    overwrites hand-written text.
    """
    ds = get_data_service(user_id)
    travel = ds.get_travel_by_id(travel_id)
    if not travel:
        raise ValueError("Nie znaleziono podróży")

    metrics = build_metrics(user_id, travel_id)
    if not metrics:
        raise ValueError("Nie znaleziono podróży")
    if not metrics.get("cities"):
        raise ValueError(
            "Podróż nie ma żadnych miast. Uzupełnij odwiedzone miasta, noclegi lub aktywności, "
            "a potem wygeneruj podsumowanie."
        )

    result: dict = {}
    sources: list[dict] = []
    model_used: Optional[str] = None

    if scope in ("all", "places"):
        places, place_sources, model_used = _generate_places(metrics, travel, only_city=city)
        result["places"] = places
        sources.extend(place_sources)

    if scope in ("all", "climate"):
        climate, climate_sources = _generate_climate(metrics, travel)
        result["climate"] = climate
        sources.extend(climate_sources)

    if scope in ("all", "narrative", "attractions", "culture", "practical"):
        country_facts = {c: ext.country_facts(c) for c in (metrics.get("countries") or [])[:3]}
        if any(country_facts.values()):
            sources.append(ext.source_entry("REST Countries", "https://restcountries.com/", "MPL-2.0"))
        timeline = build_timeline(
            travel,
            ds.get_flights_by_travel_id(travel_id),
            ds.get_car_trips_by_travel_id(travel_id),
            ds.get_other_transports_by_travel_id(travel_id),
            ds.get_expense_items_by_travel_id(travel_id),
        )
        prompt = "\n\n".join([
            _EDITORIAL_RULES,
            f"Podróż: {travel.get('name')} ({travel.get('startDate')} – {travel.get('endDate')}).",
            "Policzone statystyki (używaj ich, nie licz sam):\n" + json.dumps({
                k: metrics[k] for k in ("days", "countries", "participants", "counts", "distance", "cost", "cities")
            }, ensure_ascii=False)[:20000],
            "Przebieg (timeline):\n" + json.dumps(timeline, ensure_ascii=False)[:40000],
            "Odwiedzone aktywności (użyj ich id w attractions[].expenseItemId):\n"
            + json.dumps(metrics.get("activities") or [], ensure_ascii=False)[:20000],
            "Fakty o krajach (angielski):\n" + json.dumps(country_facts, ensure_ascii=False)[:8000],
            "Zwróć obiekt JSON dokładnie w tym kształcie:\n" + _rest_schema(),
        ])
        parsed, model_used = complete_json(_SYSTEM_PROMPT, prompt, max_tokens=24000, usage_user_id=user_id, usage_operation="summary_generate")

        wanted = {
            "narrative": ("headline", "lead", "narrative", "phases", "route"),
            "attractions": ("attractions",),
            "culture": ("culture", "events", "context", "seasonContext"),
            "practical": ("practical", "glossary"),
        }
        keys = (
            [k for group in wanted.values() for k in group]
            if scope == "all"
            else list(wanted.get(scope, ()))
        )
        for key in keys:
            if key in parsed:
                result[key] = parsed[key]

    # Deduplicate attributions by URL — the same Wikipedia page backs several sections.
    seen: set[str] = set()
    deduped = []
    for source in sources:
        url = source.get("url")
        if url and url not in seen:
            seen.add(url)
            deduped.append(source)
    if deduped:
        result["sources"] = deduped

    result["generatedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    if model_used:
        result["generatedBy"] = model_used
    result["coverage"] = {
        "citiesVisited": len(metrics.get("cities") or []),
        "citiesDescribed": len(result.get("places") or []),
        "attractionsVisited": len(metrics.get("activities") or []),
        "kmTotal": metrics["distance"]["totalKm"],
        "nights": metrics["counts"]["nights"],
    }
    return result
