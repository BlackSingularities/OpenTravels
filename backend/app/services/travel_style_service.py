"""What the user's own history says about how they travel.

The trip planner is only worth anything if the proposal matches how this person
actually travels, so the profile is derived from their records rather than
asked for in a form. It is deliberately compact (a few KB): the model needs
aggregates and tendencies, not every row in the database.
"""
from collections import Counter, defaultdict
from datetime import date
from typing import Any, Optional

from .canonical import effective_checkin, effective_checkout, provider_of, visited_cities
from .data_service import get_data_service
from .expense_aggregator import build_all_expenses
from ..instance import main_currency


def _num(value: Any) -> float:
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def _parse_date(raw: Any) -> Optional[date]:
    if not raw:
        return None
    try:
        return date.fromisoformat(str(raw)[:10])
    except ValueError:
        return None


def _trip_days(travel: dict) -> int:
    start, end = _parse_date(travel.get("startDate")), _parse_date(travel.get("endDate"))
    return (end - start).days + 1 if start and end and end >= start else 0


def _share(counter: Counter, limit: int = 6) -> list[dict]:
    total = sum(counter.values())
    if not total:
        return []
    return [
        {"name": name, "count": count, "share": round(count / total, 3)}
        for name, count in counter.most_common(limit)
    ]


def build_style_profile(user_id: int) -> dict:
    """Aggregate travel style. Returns zeroed sections when there is no history."""
    ds = get_data_service(user_id)
    travels = ds.travels
    flights = ds.flights
    car_trips = ds.car_trips
    others = ds.other_transports
    items = ds.expense_items
    photos = ds.photos

    if not travels:
        return {
            "travelCount": 0,
            "signals": ["Brak historii podróży — plan powstanie wyłącznie na podstawie Twojego zapytania."],
        }

    by_travel_days = {t["id"]: _trip_days(t) for t in travels}
    total_days = sum(by_travel_days.values())

    expenses = build_all_expenses(travels, flights, car_trips, others, items)
    total_pln = sum(_num(e.get("amountPln")) for e in expenses)
    category_pln: dict[str, float] = defaultdict(float)
    for expense in expenses:
        category_pln[expense.get("category") or "inne"] += _num(expense.get("amountPln"))

    activities = [i for i in items if i.get("kind") == "activity"]
    purchases = [i for i in items if i.get("kind") == "purchase"]

    accommodations = [acc for t in travels for acc in (t.get("accommodation") or [])]
    nights_per_stay = []
    for acc in accommodations:
        check_in, check_out = _parse_date(effective_checkin(acc)), _parse_date(effective_checkout(acc))
        if check_in and check_out and check_out > check_in:
            nights_per_stay.append((check_out - check_in).days)

    km_by_mode: dict[str, float] = defaultdict(float)
    km_by_mode["flight"] = sum(_num(f.get("distance")) for f in flights)
    km_by_mode["car"] = sum(_num(c.get("distance")) for c in car_trips)
    for transport in others:
        km_by_mode[transport.get("type") or "other"] += _num(
            transport.get("distance") or (transport.get("gpxStats") or {}).get("distanceKm")
        )
    km_total = sum(km_by_mode.values()) or 1

    months = Counter()
    for travel in travels:
        start = _parse_date(travel.get("startDate"))
        if start:
            months[start.month] += 1

    countries = Counter(c for t in travels for c in (t.get("countries") or []))
    cities = Counter(entry["city"] for t in travels for entry in visited_cities(t) if entry.get("city"))
    party_sizes = [len(t.get("participants") or []) for t in travels if t.get("participants")]
    accommodation_prices = [
        _num(acc.get("pricePln") or (acc.get("price") if str(acc.get("currency") or main_currency()).upper() == main_currency() else 0))
        for acc in accommodations if acc.get("price")
    ]

    profile = {
        "travelCount": len(travels),
        "pace": {
            "avgTripDays": round(total_days / len(travels), 1) if travels else 0,
            "longestTripDays": max(by_travel_days.values(), default=0),
            "shortestTripDays": min((d for d in by_travel_days.values() if d), default=0),
            "activitiesPerDay": round(len(activities) / total_days, 2) if total_days else 0,
            "photosPerDay": round(len(photos) / total_days, 1) if total_days else 0,
        },
        "budget": {
            "avgPerDayPln": round(total_pln / total_days, 2) if total_days else 0,
            "avgPerTripPln": round(total_pln / len(travels), 2) if travels else 0,
            "categoryShare": [
                {"category": name, "share": round(amount / total_pln, 3)}
                for name, amount in sorted(category_pln.items(), key=lambda kv: -kv[1])
                if total_pln
            ],
            "avgAccommodationPln": round(sum(accommodation_prices) / len(accommodation_prices), 2) if accommodation_prices else None,
        },
        "transport": {
            "kmShareByMode": [
                {"mode": mode, "share": round(km / km_total, 3), "km": round(km)}
                for mode, km in sorted(km_by_mode.items(), key=lambda kv: -kv[1]) if km
            ],
            "topAirlines": _share(Counter(f.get("airline") for f in flights if f.get("airline"))),
            "flightCount": len(flights),
            "avgFlightKm": round(km_by_mode["flight"] / len(flights)) if flights else None,
        },
        "accommodation": {
            "avgNightsPerStay": round(sum(nights_per_stay) / len(nights_per_stay), 1) if nights_per_stay else None,
            "topProviders": _share(Counter(provider_of(acc) for acc in accommodations if provider_of(acc))),
            "amenityPreference": [
                {"amenity": key, "share": round(sum(1 for a in accommodations if a.get(key)) / len(accommodations), 2)}
                for key in ("wifi", "kitchen", "airConditioning", "washingMachine", "elevator", "balcony")
                if accommodations
            ],
        },
        "interests": {
            "topCategories": _share(Counter(a.get("category") for a in activities if a.get("category"))),
            "topSubcategories": _share(Counter(a.get("subcategory") for a in activities if a.get("subcategory")), limit=8),
            "purchaseCategories": _share(Counter(p.get("category") for p in purchases if p.get("category"))),
        },
        "seasonality": {
            "tripsByMonth": [{"month": month, "trips": count} for month, count in sorted(months.items())],
            "favouriteMonths": [month for month, _ in months.most_common(3)],
        },
        "geography": {
            "countriesVisited": [{"country": name, "trips": count} for name, count in countries.most_common()],
            "citiesVisited": [name for name, _ in cities.most_common(40)],
        },
        "party": {
            "typicalSize": round(sum(party_sizes) / len(party_sizes), 1) if party_sizes else None,
        },
    }
    profile["signals"] = _signals(profile)
    return profile


def _signals(profile: dict) -> list[str]:
    """A handful of plain-Polish conclusions.

    Computed here rather than left to the model so the same history always
    yields the same read of it, and so the user can see what the planner thinks
    it knows about them.
    """
    out: list[str] = []
    pace = profile["pace"]
    budget = profile["budget"]

    def pl(value: float, decimals: int = 1) -> str:
        return f"{value:.{decimals}f}".replace(".", ",")

    if pace["avgTripDays"]:
        out.append(f"Typowy wyjazd trwa około {pace['avgTripDays']:.0f} dni.")
    if pace["activitiesPerDay"]:
        if pace["activitiesPerDay"] >= 2:
            out.append(f"Intensywne tempo, średnio {pl(pace['activitiesPerDay'], 2)} zaplanowanych punktów dziennie.")
        elif pace["activitiesPerDay"] < 1:
            out.append(f"Spokojne tempo, średnio {pl(pace['activitiesPerDay'], 2)} punktu dziennie.")
    if budget["avgPerDayPln"]:
        out.append(f"Średni koszt dnia: {budget['avgPerDayPln']:.0f} {main_currency()}.")
    for entry in budget["categoryShare"][:2]:
        if entry["share"] >= 0.25:
            out.append(f"Duży udział kategorii „{entry['category']}” w budżecie ({entry['share'] * 100:.0f}%).")

    nights = profile["accommodation"]["avgNightsPerStay"]
    if nights:
        out.append(f"Zwykle {pl(nights)} nocy w jednym miejscu przed przenosinami.")

    modes = profile["transport"]["kmShareByMode"]
    if modes and modes[0]["share"] >= 0.5:
        out.append(f"Dominujący środek transportu pod względem kilometrów: {_MODE_LABELS.get(modes[0]['mode'], modes[0]['mode'])}.")

    top_sub = profile["interests"]["topSubcategories"]
    if top_sub:
        names = ", ".join(entry["name"] for entry in top_sub[:3])
        out.append(f"Najczęściej odwiedzane typy miejsc: {names}.")

    favourite = profile["seasonality"]["favouriteMonths"]
    if favourite:
        out.append("Najczęstsze miesiące wyjazdów: " + ", ".join(_MONTH_NAMES[m - 1] for m in favourite) + ".")

    return out


_MODE_LABELS = {
    "flight": "samolot", "car": "samochód", "train": "pociąg", "bus": "autobus",
    "ferry": "prom", "metro": "metro", "tram": "tramwaj", "taxi": "taksówka",
    "walk": "pieszo", "other": "inne",
}

_MONTH_NAMES = [
    "styczeń", "luty", "marzec", "kwiecień", "maj", "czerwiec",
    "lipiec", "sierpień", "wrzesień", "październik", "listopad", "grudzień",
]
