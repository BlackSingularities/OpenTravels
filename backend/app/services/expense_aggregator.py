from typing import List, Optional

from .canonical import effective_checkin, effective_checkout
from .currency_service import currency_service
from ..instance import main_currency


def _to_float(value, default: float = 0.0) -> float:
    try:
        if value is None or value == "":
            return default
        return float(value)
    except (TypeError, ValueError):
        return default


def _manual_pln(value) -> Optional[float]:
    amount = _to_float(value, -1.0)
    return amount if amount >= 0 else None


def _convert_money(amount, currency: str, expense_date: Optional[str]) -> float:
    return currency_service.convert_to_pln(_to_float(amount), currency or main_currency(), expense_date)


_SUBCATEGORY_MAP = {
    "train": "pociąg",
    "bus": "autobus",
    "taxi": "taxi",
    "ferry": "prom",
    "metro": "metro",
    "tram": "tramwaj",
    "walk": "inne",
    "other": "inne",
    # legacy keys tolerated until every record is canonical
    "tuk-tuk": "taxi",
    "scooter": "skuter",
    "bicycle": "rower",
    "tramwaj": "tramwaj",
    "inne": "inne",
}

_TRANSPORT_NAMES = {
    "train": "Pociąg",
    "bus": "Autobus",
    "taxi": "Taxi",
    "ferry": "Prom",
    "metro": "Metro",
    "tram": "Tramwaj",
    "walk": "Pieszo",
    "car": "Samochód",
    "other": "Transport",
    # legacy keys tolerated until every record is canonical
    "tuk-tuk": "Tuk-tuk",
    "scooter": "Skuter",
    "bicycle": "Rower",
    "tramwaj": "Tramwaj",
    "inne": "Transport",
}


def _determine_acc_type(name: str) -> str:
    n = name.lower()
    if "hotel" in n:
        return "hotel"
    if "resort" in n:
        return "resort"
    if "villa" in n or "willa" in n:
        return "willa"
    if "hostel" in n:
        return "hostel"
    if "apartament" in n or "apartment" in n or "studio" in n:
        return "apartament"
    return "hotel"


def _accommodation_expense(acc: dict, travel_id: str) -> Optional[dict]:
    check_in = effective_checkin(acc)
    if not acc.get("name") or not check_in:
        return None
    if _to_float(acc.get("price")) <= 0:
        return None
    name = acc["name"]
    return {
        "id": f"acc_{travel_id}_{name.replace(' ', '_')[:40]}",
        "travelId": travel_id,
        "category": "zakwaterowanie",
        "subcategory": _determine_acc_type(name),
        "name": name,
        "amount": acc.get("price", 0) or 0,
        "currency": acc.get("currency", main_currency()),
        "manualAmountPln": _manual_pln(acc.get("pricePln")),
        "currencyConversion": acc.get("currencyConversion"),
        "date": check_in.split("T")[0] if "T" in check_in else check_in,
        "location": acc.get("address", ""),
        "coordinates": acc.get("coordinates"),
        "paymentMethod": "karta",
        "description": f"Pobyt: {check_in} – {effective_checkout(acc)}",
        "notes": acc.get("notes", ""),
        "_source": "accommodation",
    }


def _flight_expense(flight: dict) -> Optional[dict]:
    from_city = flight.get("from", {}).get("city", "")
    to_city = flight.get("to", {}).get("city", "")
    dep = flight.get("departureTime", "")
    if not from_city or not to_city or not dep:
        return None
    if _to_float(flight.get("price")) <= 0:
        return None
    return {
        "id": f"flight_{flight.get('id', dep)}",
        "travelId": flight.get("travelId", ""),
        "category": "transport",
        "subcategory": "loty",
        "name": f"Lot {from_city} → {to_city}",
        "amount": flight.get("price", 0) or 0,
        "currency": flight.get("currency", main_currency()),
        "manualAmountPln": _manual_pln(flight.get("pricePln")),
        "currencyConversion": flight.get("currencyConversion"),
        "date": dep.split("T")[0],
        "location": from_city,
        "coordinates": flight.get("from", {}).get("coordinates"),
        "paymentMethod": "karta",
        "description": f"{flight.get('airline', '')} {flight.get('flightNumber', '')}".strip(),
        "notes": flight.get("notes", ""),
        "_source": "flight",
    }


def _car_trip_expense(car: dict) -> Optional[dict]:
    if not car.get("from") or not car.get("to") or not car.get("date"):
        return None
    trip_cost = _to_float(car.get("tripCost") or car.get("rentalCost"))
    fuel_cost = _to_float(car.get("fuelCost"))
    total = trip_cost + fuel_cost
    if total <= 0:
        return None
    trip_currency = car.get("tripCurrency") or car.get("currency") or main_currency()
    fuel_currency = car.get("fuelCurrency") or main_currency()
    amount_pln = _manual_pln(car.get("pricePln"))
    if amount_pln is None:
        amount_pln = (
            _convert_money(trip_cost, trip_currency, car["date"])
            + _convert_money(fuel_cost, fuel_currency, car["date"])
        )
    return {
        "id": f"car_{car.get('id', car['date'])}",
        "travelId": car.get("travelId", ""),
        "category": "transport",
        "subcategory": "przejazd",
        "name": f"Przejazd samochodem: {car['from']} → {car['to']}",
        "amount": total,
        "currency": trip_currency if fuel_cost == 0 or trip_currency == fuel_currency else main_currency(),
        "manualAmountPln": round(amount_pln, 2),
        "currencyConversions": car.get("currencyConversions"),
        "date": car["date"],
        "location": car["from"],
        "coordinates": car.get("fromCoordinates"),
        "paymentMethod": "karta",
        "description": f"{car.get('vehicle', 'Samochód')} — {car.get('distance', 0)} km",
        "notes": car.get("notes", ""),
        "_source": "car",
    }


def _other_transport_expense(t: dict) -> Optional[dict]:
    dep_date = t.get("date") or t.get("departureTime")
    if not dep_date:
        return None
    if _to_float(t.get("price")) <= 0:
        return None
    date_str = dep_date.split("T")[0] if "T" in dep_date else dep_date
    t_type = t.get("type", "")
    is_cash = t_type in ("taxi", "tuk-tuk")
    from_label = t.get("from") or ""
    to_label = t.get("to") or "?"
    t["from"] = from_label
    t["to"] = to_label
    return {
        "id": f"transport_{t.get('id', date_str)}",
        "travelId": t.get("travelId", ""),
        "category": "transport",
        "subcategory": _SUBCATEGORY_MAP.get(t_type, "inne"),
        "name": f"{_TRANSPORT_NAMES.get(t_type, 'Transport')}: {t['from']} → {t['to']}",
        "amount": t.get("price", 0) or 0,
        "currency": t.get("currency", main_currency()),
        "manualAmountPln": _manual_pln(t.get("pricePln")),
        "currencyConversion": t.get("currencyConversion"),
        "date": date_str,
        "location": t["from"],
        "coordinates": t.get("fromCoordinates"),
        "paymentMethod": "gotówka" if is_cash else "karta",
        "description": t.get("operator") or t.get("vehicleType") or "",
        "notes": t.get("notes", ""),
        "_source": "transport",
    }


_FOOD_SOUVENIR_TYPES = {"jedzenie", "food", "alkohol", "alcohol"}


def _purchase_expense(s: dict) -> Optional[dict]:
    # A purchase counts as an expense as soon as it has a name and a price. The
    # date is optional in the purchases editor, so requiring it here silently
    # dropped dateless entries (e.g. grocery/food purchases) from the expense
    # list — do NOT require it.
    if not s.get("name"):
        return None
    if _to_float(s.get("price")) <= 0:
        return None
    # Food/drink purchases belong in the "jedzenie" bucket; everything else stays
    # under general shopping ("zakupy"). Item kind (Magnes/Koszulka/Jedzenie/...)
    # lives in "category" on the unified expenses record.
    is_food = str(s.get("category") or "").strip().lower() in _FOOD_SOUVENIR_TYPES
    return {
        "id": s["id"],
        "travelId": s.get("travelId", ""),
        "category": "jedzenie" if is_food else "zakupy",
        "subcategory": "spożywcze" if is_food else "prezenty",
        "name": s["name"],
        "amount": s.get("price", 0) or 0,
        "currency": s.get("currency", main_currency()),
        "manualAmountPln": _manual_pln(s.get("pricePln")),
        "currencyConversion": s.get("currencyConversion"),
        "date": s.get("date") or "",
        "location": s.get("location", ""),
        "coordinates": s.get("coordinates"),
        "paymentMethod": "karta",
        "description": s.get("description", ""),
        "notes": s.get("notes", ""),
        # Preserve freshly signed media URLs from DataService. The expenses API
        # used to drop these fields while flattening purchases, leaving both the
        # expenses page and its detail modal without an image to render.
        "imagePath": s.get("imagePath"),
        "thumbnailPath": s.get("thumbnailPath"),
        "_source": "purchase",
    }


def _activity_expense(entry: dict) -> Optional[dict]:
    if _to_float(entry.get("price")) <= 0:
        return None
    name = entry.get("name") or entry.get("description", "Aktywność")
    return {
        "id": entry["id"],
        "travelId": entry.get("travelId", ""),
        "category": entry.get("category", "atrakcje"),
        "subcategory": entry.get("subcategory", "bilety"),
        "name": name,
        "amount": entry["price"],
        "currency": entry.get("currency", main_currency()),
        "manualAmountPln": _manual_pln(entry.get("pricePln")),
        "currencyConversion": entry.get("currencyConversion"),
        "date": entry.get("date", ""),
        "location": entry.get("location", ""),
        "coordinates": entry.get("coordinates"),
        "paymentMethod": entry.get("paymentMethod", "karta"),
        "description": entry.get("description", ""),
        "notes": entry.get("notes", ""),
        "imagePath": entry.get("imagePath"),
        "thumbnailPath": entry.get("thumbnailPath"),
        "_source": "activity",
    }


def build_all_expenses(
    travels: list,
    flights: list,
    car_trips: list,
    other_transports: list,
    expense_items: list,
    with_source: bool = False,
) -> List[dict]:
    """Flatten every priced record into expense rows.

    ``with_source`` attaches the originating record as ``sourceRecord`` so the
    frontend can open that record's own detail modal; leave it off for
    internal consumers (statistics, AI prompts) that only need the figures.
    """
    expenses = []

    def add(exp: Optional[dict], record: dict) -> None:
        if not exp:
            return
        if with_source:
            exp["sourceRecord"] = record
        expenses.append(exp)

    for travel in travels:
        for acc in travel.get("accommodation", []):
            add(_accommodation_expense(acc, travel["id"]), {**acc, "travelId": travel["id"]})

    for flight in flights:
        add(_flight_expense(flight), flight)

    for car in car_trips:
        add(_car_trip_expense(car), car)

    for t in other_transports:
        add(_other_transport_expense(t), t)

    for item in expense_items:
        exp = _activity_expense(item) if item.get("kind") == "activity" else \
            _purchase_expense(item) if item.get("kind") == "purchase" else None
        add(exp, item)

    # Enrich with PLN amounts
    for exp in expenses:
        amount = _to_float(exp.get("amount"))
        exp["amount"] = amount
        if exp.get("manualAmountPln") is not None:
            exp["amountPln"] = round(_to_float(exp["manualAmountPln"]), 2)
        else:
            exp["amountPln"] = currency_service.convert_to_pln(
                amount, exp["currency"], exp.get("date")
            )
        exp.pop("manualAmountPln", None)

    return expenses
