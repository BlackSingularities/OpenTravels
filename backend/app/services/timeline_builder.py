from typing import List, Optional

from .canonical import effective_checkin, effective_checkout
from .currency_service import currency_service

_PL_TO_EN_TYPE = {
    'pociąg': 'train', 'autobus': 'bus', 'prom': 'ferry',
    'metro': 'metro', 'tramwaj': 'tram', 'taksówka': 'taxi',
    'pieszo': 'walk', 'inne': 'other', 'rower': 'bicycle',
}


def _normalize_transport_type(t: str | None) -> str | None:
    if not t:
        return t
    return _PL_TO_EN_TYPE.get(t, t)


def _to_float(value, default: float = 0.0) -> float:
    try:
        if value is None or value == "":
            return default
        return float(value)
    except (TypeError, ValueError):
        return default


def _price_pln(item: dict, amount_key: str, currency_key: str, date: Optional[str]) -> Optional[float]:
    amount = _to_float(item.get(amount_key), -1.0)
    if amount < 0:
        return None
    existing = item.get("pricePln")
    if existing is not None:
        return _to_float(existing)
    return currency_service.convert_to_pln(amount, item.get(currency_key) or "PLN", date)


_FOOD_PURCHASE_TYPES = {"jedzenie", "food", "alkohol", "alcohol"}


def _activity_entry(entry: dict) -> dict:
    return {
        **entry,
        "type": "activity",
        "_sortKey": _sort_key(entry.get("date"), entry.get("time")),
    }


def _purchase_entry(s: dict) -> Optional[dict]:
    date_raw = str(s.get("date") or "")
    date_str = date_raw.split("T")[0] if "T" in date_raw else date_raw
    if not date_str:
        return None  # needs a date to sit on a day; dateless purchases still count as expenses
    time_str = s.get("time") or (date_raw.split("T")[1][:5] if "T" in date_raw else None)
    # Purchase category (Magnes/Koszulka/Jedzenie/...) lives in "category" on the
    # unified expenses record.
    s_type = str(s.get("category") or "").strip().lower()
    return {
        **s,
        "type": "purchase",
        "category": "jedzenie" if s_type in _FOOD_PURCHASE_TYPES else "zakupy",
        "souvenirType": s.get("category"),
        "date": date_str,
        "time": time_str,
        "name": s.get("name"),
        "location": s.get("location") or s.get("shop") or "",
        "shop": s.get("shop"),
        "price": s.get("price"),
        "currency": s.get("currency", "PLN"),
        "pricePln": _price_pln(s, "price", "currency", date_str),
        "notes": s.get("notes"),
        "_sortKey": _sort_key(date_str, time_str),
    }


def build_timeline(
    travel: dict,
    flights: list,
    car_trips: list,
    other_transports: list,
    expense_items: Optional[list] = None,
    with_source: bool = False,
) -> List[dict]:
    """Day-ordered events of one travel.

    ``with_source`` attaches the originating record as ``sourceRecord`` to the
    events built from picked fields (flights, transports, stays), so the
    frontend can open that record's own detail modal. Activities and purchases
    already carry their whole record.
    """
    timeline = []

    def source(record: dict) -> dict:
        return {"sourceRecord": record} if with_source else {}

    # Activities + purchases from the unified "expenses" table (data.kind).
    for item in (expense_items or []):
        if item.get("kind") == "activity":
            timeline.append(_activity_entry(item))
        elif item.get("kind") == "purchase":
            entry = _purchase_entry(item)
            if entry:
                timeline.append(entry)

    # Flights
    for flight in flights:
        dep = flight.get("departureTime", "")
        date_str = dep.split("T")[0] if "T" in dep else dep
        time_str = dep.split("T")[1][:5] if "T" in dep else None
        timeline.append({
            "type": "flight",
            "date": date_str,
            "time": time_str,
            "flightNumber": flight.get("flightNumber"),
            "airline": flight.get("airline"),
            "from": flight.get("from"),
            "to": flight.get("to"),
            "departureTime": flight.get("departureTime"),
            "arrivalTime": flight.get("arrivalTime"),
            "duration": flight.get("duration"),
            "price": flight.get("price"),
            "currency": flight.get("currency", "PLN"),
            "pricePln": _price_pln(flight, "price", "currency", date_str),
            "notes": flight.get("notes"),
            **source(flight),
            "_sortKey": _sort_key(date_str, time_str),
        })

    # Other transports
    for t in other_transports:
        dep = t.get("departureTime") or t.get("date", "")
        date_str = dep.split("T")[0] if "T" in dep else dep
        time_str = dep.split("T")[1][:5] if "T" in dep else None
        timeline.append({
            "type": "transport",
            "transportType": _normalize_transport_type(t.get("type")),
            "date": date_str,
            "time": time_str,
            "from": t.get("from"),
            "to": t.get("to"),
            "departureTime": t.get("departureTime"),
            "arrivalTime": t.get("arrivalTime"),
            "operator": t.get("operator"),
            "price": t.get("price"),
            "currency": t.get("currency", "PLN"),
            "pricePln": _price_pln(t, "price", "currency", date_str),
            "notes": t.get("notes"),
            **source(t),
            "_sortKey": _sort_key(date_str, time_str),
        })

    # Car trips
    for car in car_trips:
        date_str = car.get("date", "")
        time_str = car.get("departureTime") or None
        # departureTime may be just "HH:MM" or a full datetime
        if time_str and "T" in time_str:
            date_str = time_str.split("T")[0]
            time_str = time_str.split("T")[1][:5]
        elif time_str and len(time_str) <= 5:
            pass  # already "HH:MM"
        trip_cost = car.get("tripCost") or car.get("rentalCost") or 0
        fuel_cost = car.get("fuelCost") or 0
        trip_currency = car.get("tripCurrency") or "PLN"
        fuel_currency = car.get("fuelCurrency") or "PLN"
        car_price_pln = car.get("pricePln")
        if car_price_pln is not None:
            car_price_pln = _to_float(car_price_pln)
        else:
            car_price_pln = round(
                currency_service.convert_to_pln(_to_float(trip_cost), trip_currency, date_str)
                + currency_service.convert_to_pln(_to_float(fuel_cost), fuel_currency, date_str),
                2,
            )
        timeline.append({
            "type": "transport",
            "transportType": "car",
            "date": date_str,
            "time": time_str,
            "from": car.get("from"),
            "to": car.get("to"),
            "vehicle": car.get("vehicle"),
            "distance": car.get("distance"),
            "price": _to_float(trip_cost) + _to_float(fuel_cost),
            "currency": trip_currency if not _to_float(fuel_cost) or trip_currency == fuel_currency else "PLN",
            "pricePln": car_price_pln,
            "notes": car.get("notes"),
            **source(car),
            "_sortKey": _sort_key(date_str, time_str),
        })

    # Accommodation check-ins / check-outs — prefer the real arrival/departure
    # (actualCheckIn/actualCheckOut) over the booked reservation when recorded.
    for acc in travel.get("accommodation", []):
        check_in = effective_checkin(acc)
        check_out = effective_checkout(acc)
        ci_date = check_in.split("T")[0] if "T" in check_in else check_in
        ci_time = check_in.split("T")[1][:5] if "T" in check_in else None
        co_date = check_out.split("T")[0] if "T" in check_out else check_out
        co_time = check_out.split("T")[1][:5] if "T" in check_out else None

        timeline.append({
            "type": "accommodation-checkin",
            "date": ci_date,
            "time": ci_time,
            "name": acc.get("name"),
            "address": acc.get("address"),
            "price": acc.get("price"),
            "currency": acc.get("currency", "PLN"),
            "pricePln": _price_pln(acc, "price", "currency", ci_date),
            "coordinates": acc.get("coordinates"),
            **source(acc),
            "_sortKey": _sort_key(ci_date, ci_time or "14:00"),
        })
        timeline.append({
            "type": "accommodation-checkout",
            "date": co_date,
            "time": co_time,
            "name": acc.get("name"),
            "address": acc.get("address"),
            "coordinates": acc.get("coordinates"),
            **source(acc),
            "_sortKey": _sort_key(co_date, co_time or "11:00"),
        })

    timeline.sort(key=lambda e: e.get("_sortKey", ""))
    return timeline


def _sort_key(date: Optional[str], time: Optional[str]) -> str:
    d = date or "0000-00-00"
    t = time or "00:00"
    return f"{d}T{t}"
