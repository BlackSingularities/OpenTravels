from typing import List
from collections import defaultdict
from datetime import date, timedelta

from .currency_service import currency_service
from .expense_aggregator import build_all_expenses
from .canonical import effective_checkin, effective_checkout, visited_cities
from ..instance import main_currency


MONTH_TO_SEASON = {
    1: "Zima", 2: "Zima", 3: "Wiosna", 4: "Wiosna", 5: "Wiosna",
    6: "Lato", 7: "Lato", 8: "Lato", 9: "Jesień", 10: "Jesień",
    11: "Jesień", 12: "Zima",
}

MONTH_NAMES = [
    "Sty", "Lut", "Mar", "Kwi", "Maj", "Cze",
    "Lip", "Sie", "Wrz", "Paź", "Lis", "Gru",
]


def _days(t: dict) -> int:
    if not t.get("startDate") or not t.get("endDate"):
        return 0
    try:
        return max(0, (date.fromisoformat(t["endDate"]) - date.fromisoformat(t["startDate"])).days + 1)
    except Exception:
        return 0


def _parse_date(value) -> date | None:
    if not value:
        return None
    try:
        return date.fromisoformat(str(value)[:10])
    except Exception:
        return None


def _add_month(d: date) -> date:
    if d.month == 12:
        return date(d.year + 1, 1, 1)
    return date(d.year, d.month + 1, 1)


def _month_overlaps(start: date, end: date):
    cursor = date(start.year, start.month, 1)
    inclusive_end = end + timedelta(days=1)
    while cursor <= end:
        next_month = _add_month(cursor)
        segment_start = max(start, cursor)
        segment_end = min(inclusive_end, next_month)
        days = max(0, (segment_end - segment_start).days)
        yield cursor.year, cursor.month, days
        cursor = next_month


def calculate_statistics(
    travels: list,
    flights: list,
    car_trips: list,
    other_transports: list,
    expense_items: list,
    photos: list,
    all_transports: list | None = None,
) -> dict:
    all_countries: set = set()
    all_cities: set = set()
    total_days = 0

    for t in travels:
        for c in t.get("countries", []):
            all_countries.add(c)
        for miasto in visited_cities(t):
            all_cities.add(f"{miasto['city']}, {miasto['country']}")
        total_days += _days(t)

    # ── Transport ────────────────────────────────────────────────────────────
    total_flight_km = sum(f.get("distance", 0) or 0 for f in flights)
    total_flight_min = sum(f.get("duration", 0) or 0 for f in flights)
    total_car_km = sum(c.get("distance", 0) or 0 for c in car_trips)
    total_other_km = sum(t.get("distance", 0) or 0 for t in other_transports)
    total_km = total_flight_km + total_car_km + total_other_km

    transport_counts: dict = defaultdict(int)
    transport_counts["flight"] = len(flights)
    for t in other_transports:
        transport_counts[t.get("type", "other")] += 1
    transport_counts["car"] = len(car_trips)

    # ── Airlines & aircraft ──────────────────────────────────────────────────
    airlines: dict = defaultdict(int)
    aircraft_types: dict = defaultdict(int)
    longest_flight_data = None
    most_expensive_flight_data = None
    max_flight_dist = -1
    max_flight_cost = -1.0
    routes: dict = defaultdict(int)
    flight_classes: dict = defaultdict(int)
    flight_costs_total = 0.0

    for f in flights:
        if f.get("airline"):
            airlines[f["airline"]] += 1
        if f.get("aircraft"):
            aircraft_types[f["aircraft"]] += 1
        fc = f.get("class") or f.get("flightClass") or "economy"
        flight_classes[fc] += 1
        dist = f.get("distance") or 0
        cost = f.get("pricePln") or 0
        flight_costs_total += cost
        from_info = f.get("from") or {}
        to_info = f.get("to") or {}
        from_city = from_info.get("city", "")
        to_city = to_info.get("city", "")
        from_code = from_info.get("airport", "")
        to_code = to_info.get("airport", "")
        if from_code and to_code:
            routes[f"{from_code}–{to_code}"] += 1
        route_str = f"{from_city} → {to_city}" if from_city and to_city else (
            f"{from_code} → {to_code}" if from_code and to_code else None
        )
        if dist > max_flight_dist:
            max_flight_dist = dist
            longest_flight_data = {
                "distance": dist,
                "route": route_str,
                "duration": f.get("duration"),
                "from": from_city or from_code,
                "to": to_city or to_code,
            }
        if cost > max_flight_cost:
            max_flight_cost = cost
            most_expensive_flight_data = {
                "pricePln": cost,
                "route": route_str,
            }

    top_airlines = sorted(airlines.items(), key=lambda x: x[1], reverse=True)[:10]
    top_aircraft = sorted(aircraft_types.items(), key=lambda x: x[1], reverse=True)[:8]
    most_frequent_route = max(routes.items(), key=lambda x: x[1]) if routes else None
    avg_flight_cost = round(flight_costs_total / len(flights), 2) if flights else 0

    # ── Airport stats ────────────────────────────────────────────────────────
    airport_visits: dict = defaultdict(int)
    airport_info: dict = {}
    for f in flights:
        from_info = f.get("from") or {}
        to_info = f.get("to") or {}
        from_code = from_info.get("airport")
        to_code = to_info.get("airport")
        if from_code:
            airport_visits[from_code] += 1
            airport_info[from_code] = from_info
        if to_code:
            airport_visits[to_code] += 1
            airport_info[to_code] = to_info

    top_airports = sorted(airport_visits.items(), key=lambda x: x[1], reverse=True)[:10]
    most_used_airport = None
    if top_airports:
        code, cnt = top_airports[0]
        most_used_airport = {
            "code": code,
            "city": airport_info.get(code, {}).get("city", ""),
            "total": cnt,
        }

    # ── Geographic extremes from flights ─────────────────────────────────────
    max_lat, min_lat = -90.0, 90.0
    max_lon, min_lon = -180.0, 180.0
    max_lat_loc = min_lat_loc = max_lon_loc = min_lon_loc = None

    for f in flights:
        for endpoint in [f.get("from") or {}, f.get("to") or {}]:
            coords = endpoint.get("coordinates")
            if coords and len(coords) == 2:
                try:
                    lat, lon = float(coords[0]), float(coords[1])
                    city = endpoint.get("city") or endpoint.get("airport", "")
                    if lat > max_lat:
                        max_lat = lat
                        max_lat_loc = city
                    if lat < min_lat:
                        min_lat = lat
                        min_lat_loc = city
                    if lon > max_lon:
                        max_lon = lon
                        max_lon_loc = city
                    if lon < min_lon:
                        min_lon = lon
                        min_lon_loc = city
                except Exception:
                    pass

    geographic_extremes = {
        "north": {"lat": round(max_lat, 2), "location": max_lat_loc} if max_lat_loc else None,
        "south": {"lat": round(min_lat, 2), "location": min_lat_loc} if min_lat_loc else None,
        "east": {"lon": round(max_lon, 2), "location": max_lon_loc} if max_lon_loc else None,
        "west": {"lon": round(min_lon, 2), "location": min_lon_loc} if min_lon_loc else None,
    }

    # ── Expenses ─────────────────────────────────────────────────────────────
    expenses = build_all_expenses(travels, flights, car_trips, other_transports, expense_items)
    total_pln = sum(e.get("amountPln", 0) or 0 for e in expenses)
    by_category: dict = defaultdict(float)
    by_travel: dict = defaultdict(float)
    for e in expenses:
        by_category[e["category"]] += e.get("amountPln", 0) or 0
        by_travel[e["travelId"]] += e.get("amountPln", 0) or 0

    avg_per_day = round(total_pln / total_days, 2) if total_days > 0 else 0
    avg_per_country = round(total_pln / len(all_countries), 0) if all_countries else 0

    # ── Accommodation (from travels) ─────────────────────────────────────────
    total_stays = 0
    total_nights = 0
    provider_counts: dict = defaultdict(int)
    amenity_counts: dict = defaultdict(int)
    accommodation_cost = 0.0
    longest_stay = {"nights": 0, "city": ""}

    for t in travels:
        for acc in t.get("accommodation", []):
            total_stays += 1
            ci = (effective_checkin(acc) or "")[:10]
            co = (effective_checkout(acc) or "")[:10]
            nights = 0
            if ci and co:
                try:
                    nights = max(0, (date.fromisoformat(co) - date.fromisoformat(ci)).days)
                    total_nights += nights
                except Exception:
                    pass
            prov = (acc.get("provider") or "").strip()
            if prov:
                provider_counts[prov] += 1
            for amenity in ["wifi", "kitchen", "airConditioning", "washingMachine", "balcony", "elevator", "parking"]:
                if acc.get(amenity):
                    amenity_counts[amenity] += 1
            accommodation_cost += acc.get("pricePln") or 0
            if nights > longest_stay["nights"]:
                longest_stay = {"nights": nights, "city": acc.get("city", "")}

    top_provider = max(provider_counts.items(), key=lambda x: x[1]) if provider_counts else None
    avg_nights_per_stay = round(total_nights / total_stays, 1) if total_stays > 0 else 0
    avg_cost_per_night = round(accommodation_cost / total_nights, 0) if total_nights > 0 else 0

    # ── Activities (expenses.kind == "activity") ──────────────────────────────
    total_activities = 0
    free_activities = 0
    paid_activities = 0
    activity_cost = 0.0
    activity_subcategories: dict = defaultdict(int)

    for entry in expense_items:
        if entry.get("kind") != "activity":
            continue
        total_activities += 1
        cost = entry.get("pricePln") or 0
        if cost > 0:
            paid_activities += 1
            activity_cost += cost
        else:
            free_activities += 1
        sub = entry.get("subcategory") or entry.get("category", "")
        if sub:
            activity_subcategories[sub] += 1

    top_subcategory = max(activity_subcategories.items(), key=lambda x: x[1]) if activity_subcategories else None
    avg_activity_cost = round(activity_cost / paid_activities, 2) if paid_activities > 0 else 0

    # ── Other transport details ───────────────────────────────────────────────
    other_type_counts: dict = defaultdict(int)
    other_operator_counts: dict = defaultdict(int)
    other_transport_cost = 0.0

    for ot in other_transports:
        tp = ot.get("type", "other")
        other_type_counts[tp] += 1
        op = ot.get("operator") or ot.get("company") or ot.get("airline") or ""
        if op:
            other_operator_counts[op] += 1
        other_transport_cost += ot.get("pricePln") or 0

    top_other_operator = max(other_operator_counts.items(), key=lambda x: x[1]) if other_operator_counts else None
    top_other_type = max(other_type_counts.items(), key=lambda x: x[1]) if other_type_counts else None
    avg_other_cost = round(other_transport_cost / len(other_transports), 2) if other_transports else 0

    # ── Purchase details (expenses.kind == "purchase") ────────────────────────
    souvenir_types: dict = defaultdict(int)
    souvenir_countries: dict = defaultdict(int)
    souvenir_recipients: dict = defaultdict(int)
    souvenir_total_cost = 0.0
    souvenir_count = 0

    for s in expense_items:
        if s.get("kind") != "purchase":
            continue
        souvenir_count += 1
        if s.get("category"):
            souvenir_types[s["category"]] += 1
        if s.get("country"):
            souvenir_countries[s["country"]] += 1
        if s.get("recipient"):
            souvenir_recipients[s["recipient"]] += 1
        souvenir_total_cost += s.get("pricePln") or (
            s.get("price") or 0 if str(s.get("currency") or main_currency()).upper() == main_currency() else 0
        )

    top_souvenir_type = max(souvenir_types.items(), key=lambda x: x[1]) if souvenir_types else None
    top_souvenir_country = max(souvenir_countries.items(), key=lambda x: x[1]) if souvenir_countries else None
    top_souvenir_recipient = max(souvenir_recipients.items(), key=lambda x: x[1]) if souvenir_recipients else None
    avg_souvenir_cost = round(souvenir_total_cost / souvenir_count, 2) if souvenir_count else 0

    # ── Photos ────────────────────────────────────────────────────────────────
    camera_counts: dict = defaultdict(int)
    for p in photos:
        cam = p.get("camera", "Nieznany")
        camera_counts[cam] += 1
    top_camera = max(camera_counts.items(), key=lambda x: x[1]) if camera_counts else None

    # ── Seasonal / monthly / yearly ───────────────────────────────────────────
    travel_lookup = {
        t.get("id"): {
            "name": t.get("name") or t.get("title") or "Podroz",
            "days": _days(t),
        }
        for t in travels
    }

    seasonal_dist: dict = defaultdict(int)
    monthly_dist: dict = defaultdict(int)
    monthly_days: dict = defaultdict(int)
    monthly_starts: dict = defaultdict(int)
    yearly_dist: dict = defaultdict(int)
    yearly_days: dict = defaultdict(int)
    yearly_starts: dict = defaultdict(int)

    for t in travels:
        start = _parse_date(t.get("startDate"))
        end = _parse_date(t.get("endDate")) or start
        if not start or not end:
            continue
        if end < start:
            start, end = end, start

        monthly_starts[start.month] += 1
        yearly_starts[start.year] += 1

        for year, month, days in _month_overlaps(start, end):
            seasonal_dist[MONTH_TO_SEASON[month]] += 1
            monthly_dist[month] += 1
            monthly_days[month] += days
            yearly_dist[year] += 1
            yearly_days[year] += days

    most_active_month_num = max(monthly_dist, key=lambda k: monthly_dist[k]) if monthly_dist else None
    most_active_month_name = MONTH_NAMES[most_active_month_num - 1] if most_active_month_num else None
    most_active_year = max(yearly_dist, key=lambda k: yearly_dist[k]) if yearly_dist else None

    monthly_list = [
        {
            "month": MONTH_NAMES[m - 1],
            "count": monthly_dist.get(m, 0),
            "days": monthly_days.get(m, 0),
            "starts": monthly_starts.get(m, 0),
        }
        for m in range(1, 13)
    ]
    yearly_list = [
        {
            "year": str(y),
            "count": yearly_dist.get(y, 0),
            "days": yearly_days.get(y, 0),
            "starts": yearly_starts.get(y, 0),
        }
        for y in sorted(set(yearly_dist) | set(yearly_starts))
    ]

    # ── Countries frequency ───────────────────────────────────────────────────
    country_visits: dict = defaultdict(int)
    country_days: dict = defaultdict(int)
    country_last: dict = {}
    for t in travels:
        for c in t.get("countries", []):
            country_visits[c] += 1
            if t.get("startDate"):
                if c not in country_last or t["startDate"] > country_last[c]:
                    country_last[c] = t["startDate"]
        if t.get("startDate") and t.get("endDate"):
            try:
                d = max(0, (date.fromisoformat(t["endDate"]) - date.fromisoformat(t["startDate"])).days + 1)
                for c in t.get("countries", []):
                    country_days[c] += d
            except Exception:
                pass

    top_country_by_days = max(country_days.items(), key=lambda x: x[1]) if country_days else None
    top_countries_list = sorted(
        [{"name": c, "visits": country_visits[c], "totalDays": country_days[c], "lastVisit": country_last.get(c)} for c in country_visits],
        key=lambda x: (x["totalDays"], x["visits"]),
        reverse=True,
    )[:5]
    country_chart_data = [
        {"name": c, "visits": country_visits[c]}
        for c in sorted(country_visits, key=lambda k: country_visits[k], reverse=True)[:12]
    ]

    # ── Continent stats ───────────────────────────────────────────────────────
    continent_map = {
        # Europa
        "Polska": "Europa", "Włochy": "Europa", "Malta": "Europa", "Niemcy": "Europa",
        "Austria": "Europa", "Czechy": "Europa", "Bułgaria": "Europa", "Cypr": "Europa",
        "Portugalia": "Europa", "Chorwacja": "Europa", "Francja": "Europa",
        "Hiszpania": "Europa", "Grecja": "Europa", "Węgry": "Europa", "Słowacja": "Europa",
        "Słowenia": "Europa", "Rumunia": "Europa", "Serbia": "Europa", "Bośnia i Hercegowina": "Europa",
        "Czarnogóra": "Europa", "Albania": "Europa", "Macedonia Północna": "Europa",
        "Kosowo": "Europa", "Litwa": "Europa", "Łotwa": "Europa", "Estonia": "Europa",
        "Ukraina": "Europa", "Białoruś": "Europa", "Rosja": "Europa", "Mołdawia": "Europa",
        "Belgia": "Europa", "Holandia": "Europa", "Niderlandy": "Europa", "Luksemburg": "Europa",
        "Szwajcaria": "Europa", "Dania": "Europa", "Szwecja": "Europa", "Norwegia": "Europa",
        "Finlandia": "Europa", "Islandia": "Europa", "Wielka Brytania": "Europa", "Irlandia": "Europa",
        "Watykan": "Europa", "San Marino": "Europa", "Monako": "Europa", "Andora": "Europa",
        "Liechtenstein": "Europa",
        # Azja
        "Japonia": "Azja", "Chiny": "Azja", "Tajlandia": "Azja", "Wietnam": "Azja",
        "Indonezja": "Azja", "Malezja": "Azja", "Singapur": "Azja", "Indie": "Azja",
        "Kambodża": "Azja", "Laos": "Azja", "Mjanma": "Azja", "Filipiny": "Azja",
        "Korea Południowa": "Azja", "Korea Północna": "Azja", "Tajwan": "Azja",
        "Hongkong": "Azja", "Zjednoczone Emiraty Arabskie": "Azja", "Katar": "Azja",
        "Izrael": "Azja", "Jordania": "Azja", "Gruzja": "Azja", "Armenia": "Azja",
        "Azerbejdżan": "Azja", "Kazachstan": "Azja", "Uzbekistan": "Azja",
        "Sri Lanka": "Azja", "Nepal": "Azja", "Bangladesz": "Azja", "Pakistan": "Azja",
        "Iran": "Azja", "Irak": "Azja", "Arabia Saudyjska": "Azja", "Kuwejt": "Azja",
        "Oman": "Azja", "Bahrajn": "Azja", "Turcja": "Azja",
        # Ameryki
        "USA": "Ameryka Północna", "Kanada": "Ameryka Północna", "Meksyk": "Ameryka Północna",
        "Kuba": "Ameryka Północna", "Dominikana": "Ameryka Północna", "Kostaryka": "Ameryka Północna",
        "Panama": "Ameryka Północna", "Gwatemala": "Ameryka Północna",
        "Brazylia": "Ameryka Południowa", "Argentyna": "Ameryka Południowa",
        "Peru": "Ameryka Południowa", "Chile": "Ameryka Południowa", "Kolumbia": "Ameryka Południowa",
        # Afryka
        "Maroko": "Afryka", "Egipt": "Afryka", "Kenia": "Afryka", "RPA": "Afryka",
        "Ghana": "Afryka", "Nigeria": "Afryka", "Tanzania": "Afryka", "Etiopia": "Afryka",
        "Mozambik": "Afryka", "Namibia": "Afryka", "Botswana": "Afryka", "Tunezja": "Afryka",
        # Australia i Oceania
        "Australia": "Australia i Oceania", "Nowa Zelandia": "Australia i Oceania",
    }
    continents: dict = defaultdict(list)
    for country in all_countries:
        cont = continent_map.get(country, "Inne")
        continents[cont].append(country)

    cities_by_country: dict = defaultdict(list)
    for t in travels:
        for miasto in visited_cities(t):
            kraj = miasto["country"]
            mname = miasto["city"]
            if kraj and mname and mname not in cities_by_country[kraj]:
                cities_by_country[kraj].append(mname)

    # ── Records ───────────────────────────────────────────────────────────────
    longest_travel_obj = max(travels, key=_days, default=None)
    most_expensive_travel = max(by_travel.items(), key=lambda x: x[1], default=(None, 0))

    longest_travels_list = sorted(travels, key=_days, reverse=True)[:5]
    longest_travels_out = [
        {
            "id": t.get("id"),
            "name": t.get("name"),
            "startDate": t.get("startDate"),
            "endDate": t.get("endDate"),
            "countries": t.get("countries", []),
            "daysTotal": _days(t),
        }
        for t in longest_travels_list if _days(t) > 0
    ]

    continent_stats_map: dict = defaultdict(lambda: {"countries": set(), "travels": set(), "totalDays": 0.0, "totalExpenses": 0.0, "totalPhotos": 0.0})
    photo_by_travel: dict = defaultdict(int)
    for p in photos:
        tid = p.get("travelId")
        if tid:
            photo_by_travel[tid] += 1

    for t in travels:
        cont_for_travel: set = set()
        for c in t.get("countries", []):
            cont = continent_map.get(c, "Inne")
            continent_stats_map[cont]["countries"].add(c)
            continent_stats_map[cont]["travels"].add(t.get("id"))
            cont_for_travel.add(cont)
        if not cont_for_travel:
            continue

        total_trip_days = _days(t)
        travel_expense = by_travel.get(t.get("id"), 0.0)
        travel_photos = photo_by_travel.get(t.get("id"), 0)

        # Build real nights-per-country from accommodation checkIn/checkOut dates
        nights_by_country: dict[str, float] = defaultdict(float)
        for acc in t.get("accommodation", []):
            ci = _parse_date(effective_checkin(acc))
            co = _parse_date(effective_checkout(acc))
            country = acc.get("country") or ""
            if ci and co and co > ci and country:
                nights_by_country[country] += (co - ci).days

        # Map accommodation nights to continents
        nights_by_cont: dict[str, float] = defaultdict(float)
        for country, nights in nights_by_country.items():
            cont = continent_map.get(country, "Inne")
            if cont in cont_for_travel:
                nights_by_cont[cont] += nights

        acc_nights_total = sum(nights_by_cont.values())

        if acc_nights_total > 0:
            # Days covered by accommodations — use real distribution
            # Days not covered (travel days, missing acc data) — split evenly
            uncovered = max(0.0, total_trip_days - acc_nights_total)
            n_conts = max(len(cont_for_travel), 1)
            for cont in cont_for_travel:
                real_days = nights_by_cont.get(cont, 0.0) + uncovered / n_conts
                weight = real_days / max(total_trip_days, 1)
                continent_stats_map[cont]["totalDays"] += real_days
                continent_stats_map[cont]["totalExpenses"] += travel_expense * weight
                continent_stats_map[cont]["totalPhotos"] += travel_photos * weight
        else:
            # No accommodation data — fall back to equal split across continents
            n_conts = max(len(cont_for_travel), 1)
            for cont in cont_for_travel:
                continent_stats_map[cont]["totalDays"] += total_trip_days / n_conts
                continent_stats_map[cont]["totalExpenses"] += travel_expense / n_conts
                continent_stats_map[cont]["totalPhotos"] += travel_photos / n_conts

    continent_stats_out = [
        {
            "name": k,
            "countriesCount": len(v["countries"]),
            "travels": len(v["travels"]),
            "totalDays": round(v["totalDays"]),
            "totalExpenses": round(v["totalExpenses"], 0),
            "totalPhotos": round(v["totalPhotos"]),
        }
        for k, v in continent_stats_map.items() if v["travels"]
    ]
    continent_stats_out.sort(key=lambda x: x["totalDays"], reverse=True)

    avg_trip_days = round(total_days / len(travels), 1) if travels else 0

    return {
        "general": {
            "totalTravels": len(travels),
            "totalCountries": len(all_countries),
            "totalCities": len(all_cities),
            "totalDays": total_days,
            "totalDistanceKm": round(total_km, 1),
            "totalSouvenirs": souvenir_count,
            "avgTripDays": avg_trip_days,
            "totalActivities": total_activities,
        },
        "transport": {
            "totalFlights": len(flights),
            "totalFlightKm": round(total_flight_km, 1),
            "totalFlightMinutes": total_flight_min,
            "totalCarKm": round(total_car_km, 1),
            "totalCarRentals": len(car_trips),
            "topAirports": [{"code": a, "visits": v} for a, v in top_airports],
            "breakdown": dict(transport_counts),
            "mostUsedAirport": most_used_airport,
            "mostFrequentRoute": {"route": most_frequent_route[0], "count": most_frequent_route[1]} if most_frequent_route else None,
            "totalAirports": len(airport_visits),
            "avgFlightCost": avg_flight_cost,
            "flightClasses": dict(flight_classes),
        },
        "financial": {
            "totalPln": round(total_pln, 2),
            "byCategory": {k: round(v, 2) for k, v in by_category.items()},
            "byTravel": {k: round(v, 2) for k, v in by_travel.items()},
            "avgPerDay": avg_per_day,
            "avgPerCountry": avg_per_country,
        },
        "locations": {
            "countries": sorted(all_countries),
            "continents": {k: sorted(v) for k, v in continents.items()},
            "citiesByCountry": {k: sorted(v) for k, v in cities_by_country.items()},
            "topCountryByDays": {"name": top_country_by_days[0], "days": top_country_by_days[1]} if top_country_by_days else None,
        },
        "photos": {
            "total": len(photos),
            "byCameras": dict(camera_counts),
            "topCamera": {"name": top_camera[0], "count": top_camera[1]} if top_camera else None,
        },
        "airlines": {
            "topAirlines": [{"name": a, "count": c} for a, c in top_airlines],
            "totalAirlines": len(airlines),
            "topAircraft": [{"name": a, "count": c} for a, c in top_aircraft],
            "longestFlight": longest_flight_data,
            "mostExpensiveFlight": most_expensive_flight_data,
        },
        "accommodation": {
            "totalStays": total_stays,
            "totalNights": total_nights,
            "avgNightsPerStay": avg_nights_per_stay,
            "totalCost": round(accommodation_cost, 0),
            "avgCostPerNight": avg_cost_per_night,
            "topProvider": {"name": top_provider[0], "count": top_provider[1]} if top_provider else None,
            "longestStay": longest_stay,
            "amenities": dict(amenity_counts),
        },
        "activities": {
            "total": total_activities,
            "freeCount": free_activities,
            "paidCount": paid_activities,
            "totalCost": round(activity_cost, 0),
            "avgCost": avg_activity_cost,
            "topSubcategory": {"name": top_subcategory[0], "count": top_subcategory[1]} if top_subcategory else None,
            "bySubcategory": dict(sorted(activity_subcategories.items(), key=lambda x: x[1], reverse=True)[:10]),
        },
        "otherTransport": {
            "total": len(other_transports),
            "typesCount": len(other_type_counts),
            "totalCost": round(other_transport_cost, 0),
            "avgCost": avg_other_cost,
            "topOperator": {"name": top_other_operator[0], "count": top_other_operator[1]} if top_other_operator else None,
            "topType": {"name": top_other_type[0], "count": top_other_type[1]} if top_other_type else None,
            "byType": dict(sorted(other_type_counts.items(), key=lambda x: x[1], reverse=True)),
        },
        "souvenirStats": {
            "totalCost": round(souvenir_total_cost, 0),
            "avgCost": avg_souvenir_cost,
            "topType": {"name": top_souvenir_type[0], "count": top_souvenir_type[1]} if top_souvenir_type else None,
            "topCountry": {"name": top_souvenir_country[0], "count": top_souvenir_country[1]} if top_souvenir_country else None,
            "topRecipient": {"name": top_souvenir_recipient[0], "count": top_souvenir_recipient[1]} if top_souvenir_recipient else None,
            "byType": dict(sorted(souvenir_types.items(), key=lambda x: x[1], reverse=True)),
        },
        "patterns": {
            "seasonalDistribution": dict(seasonal_dist),
            "monthlyDistribution": monthly_list,
            "yearlyDistribution": yearly_list,
            "mostActiveMonth": most_active_month_name,
            "mostActiveYear": str(most_active_year) if most_active_year else None,
        },
        "geographic": {
            "extremes": geographic_extremes,
            "topCountryByDays": {"name": top_country_by_days[0], "days": top_country_by_days[1]} if top_country_by_days else None,
        },
        "records": {
            "longestTravel": {"id": longest_travel_obj["id"], "name": longest_travel_obj["name"], "days": _days(longest_travel_obj)} if longest_travel_obj else None,
            "mostExpensiveTravel": {"id": most_expensive_travel[0], "amountPln": round(most_expensive_travel[1], 2)} if most_expensive_travel[0] else None,
            "longestFlight": longest_flight_data,
            "mostExpensiveFlight": most_expensive_flight_data,
        },
        "charts": {
            "countryVisits": country_chart_data,
            "airlineFlights": [{"name": a, "count": c} for a, c in top_airlines[:10]],
            "aircraftTypes": [{"name": a, "count": c} for a, c in top_aircraft],
            "expenseByTravel": [
                {
                    "id": travel_id,
                    "name": travel_lookup.get(travel_id, {}).get("name") or str(travel_id),
                    "amount": round(amount, 2),
                    "days": travel_lookup.get(travel_id, {}).get("days") or 0,
                    "perDay": round(amount / travel_lookup.get(travel_id, {}).get("days"), 2)
                    if travel_lookup.get(travel_id, {}).get("days") else 0,
                }
                for travel_id, amount in sorted(by_travel.items(), key=lambda x: x[1], reverse=True)[:10]
            ],
            "activitySubcategories": [
                {"name": name, "count": count}
                for name, count in sorted(activity_subcategories.items(), key=lambda x: x[1], reverse=True)[:12]
            ],
            "accommodationProviders": [
                {"name": name, "count": count}
                for name, count in sorted(provider_counts.items(), key=lambda x: x[1], reverse=True)[:10]
            ],
            "souvenirTypes": [
                {"name": name, "count": count}
                for name, count in sorted(souvenir_types.items(), key=lambda x: x[1], reverse=True)[:10]
            ],
            "transportDistance": [
                {"name": "Loty", "km": round(total_flight_km, 1)},
                {"name": "Auto", "km": round(total_car_km, 1)},
                {"name": "Inne", "km": round(total_other_km, 1)},
            ],
            "otherTransportTypes": [
                {"name": tp, "count": cnt}
                for tp, cnt in sorted(other_type_counts.items(), key=lambda x: x[1], reverse=True)
            ],
        },
        "dashboard": {
            "topCountries": top_countries_list,
            "longestTravels": longest_travels_out,
            "continentStats": continent_stats_out,
        },
    }


def calculate_transport_statistics(flights: list, car_trips: list, other_transports: list) -> dict:
    from collections import defaultdict

    # ── Flights ──────────────────────────────────────────────────────────────
    total_flight_km = sum(f.get("distance", 0) or 0 for f in flights)
    total_flight_min = sum(f.get("duration", 0) or 0 for f in flights)
    flight_costs_total = 0.0
    max_flight_dist = -1
    max_flight_cost = -1.0
    longest_flight_data = None
    most_expensive_flight_data = None
    airlines: dict = defaultdict(int)
    aircraft_types: dict = defaultdict(int)
    flight_classes: dict = defaultdict(int)
    routes: dict = defaultdict(int)
    airport_data: dict = {}
    connections: dict = defaultdict(int)
    flights_by_year: dict = defaultdict(lambda: {"count": 0, "km": 0.0})

    for f in flights:
        if f.get("airline"):
            airlines[f["airline"]] += 1
        if f.get("aircraft"):
            aircraft_types[f["aircraft"]] += 1
        fc = f.get("class") or f.get("flightClass") or "economy"
        flight_classes[fc] += 1
        dist = f.get("distance") or 0
        cost = f.get("pricePln") or 0
        flight_costs_total += cost
        from_info = f.get("from") or {}
        to_info = f.get("to") or {}
        from_city = from_info.get("city", "")
        to_city = to_info.get("city", "")
        from_code = from_info.get("airport", "")
        to_code = to_info.get("airport", "")

        if from_code and to_code:
            routes[f"{from_code}–{to_code}"] += 1

        route_str = f"{from_city} → {to_city}" if from_city and to_city else (
            f"{from_code} → {to_code}" if from_code and to_code else None
        )
        if dist > max_flight_dist:
            max_flight_dist = dist
            longest_flight_data = {
                "distance": dist,
                "route": route_str,
                "duration": f.get("duration"),
                "from": from_city or from_code,
                "to": to_city or to_code,
            }
        if cost > max_flight_cost:
            max_flight_cost = cost
            most_expensive_flight_data = {"pricePln": cost, "route": route_str}

        # airport data
        for code, info in [(from_code, from_info), (to_code, to_info)]:
            if not code:
                continue
            if code not in airport_data:
                airport_data[code] = {
                    "code": code,
                    "city": info.get("city", ""),
                    "country": info.get("country", ""),
                    "coordinates": info.get("coordinates"),
                    "visits": 0, "departures": 0, "arrivals": 0,
                }
            airport_data[code]["visits"] += 1
        if from_code:
            airport_data[from_code]["departures"] += 1
        if to_code:
            airport_data[to_code]["arrivals"] += 1
        if from_code and to_code:
            key = tuple(sorted([from_code, to_code]))
            connections[key] += 1

        # by year
        dep_date = f.get("departureDate") or f.get("date") or ""
        if dep_date and len(dep_date) >= 4:
            year = dep_date[:4]
            flights_by_year[year]["count"] += 1
            flights_by_year[year]["km"] += dist

    top_airlines = sorted(airlines.items(), key=lambda x: x[1], reverse=True)[:15]
    top_aircraft = sorted(aircraft_types.items(), key=lambda x: x[1], reverse=True)[:10]
    most_frequent_route = max(routes.items(), key=lambda x: x[1]) if routes else None
    top_routes = sorted(routes.items(), key=lambda x: x[1], reverse=True)[:10]
    avg_flight_km = round(total_flight_km / len(flights), 1) if flights else 0.0
    avg_flight_dur = round(total_flight_min / len(flights), 1) if flights else 0.0
    avg_flight_cost = round(flight_costs_total / len(flights), 2) if flights else 0.0

    sorted_airports = sorted(airport_data.values(), key=lambda a: a["visits"], reverse=True)
    top_connections = sorted(
        [{"from": k[0], "to": k[1], "count": v} for k, v in connections.items()],
        key=lambda x: x["count"], reverse=True
    )[:20]
    most_used_airport = None
    if sorted_airports:
        a = sorted_airports[0]
        most_used_airport = {"code": a["code"], "city": a["city"], "total": a["visits"]}

    flights_by_year_list = [
        {"year": y, "count": v["count"], "km": round(v["km"], 1)}
        for y, v in sorted(flights_by_year.items())
    ]

    # ── Cars ─────────────────────────────────────────────────────────────────
    total_car_km = sum(c.get("distance", 0) or 0 for c in car_trips)
    total_car_cost = sum(c.get("pricePln") or 0 for c in car_trips)
    avg_car_km = round(total_car_km / len(car_trips), 1) if car_trips else 0.0
    longest_car_trip = None
    max_car_dist = -1
    for c in car_trips:
        d = c.get("distance") or 0
        if d > max_car_dist:
            max_car_dist = d
            longest_car_trip = {
                "distance": d,
                "from": c.get("startLocation") or c.get("from") or "",
                "to": c.get("endLocation") or c.get("to") or "",
            }

    # ── Other transports ─────────────────────────────────────────────────────
    total_other_km = sum(t.get("distance", 0) or 0 for t in other_transports)
    total_other_cost = sum(t.get("pricePln") or 0 for t in other_transports)
    other_type_stats: dict = defaultdict(lambda: {"count": 0, "km": 0.0, "cost": 0.0})
    other_operator_counts: dict = defaultdict(int)

    for ot in other_transports:
        tp = ot.get("type") or "other"
        other_type_stats[tp]["count"] += 1
        other_type_stats[tp]["km"] += ot.get("distance") or 0
        other_type_stats[tp]["cost"] += ot.get("pricePln") or 0
        op = ot.get("operator") or ot.get("company") or ot.get("airline") or ""
        if op:
            other_operator_counts[op] += 1

    other_by_type = sorted(
        [{"name": k, "count": v["count"], "km": round(v["km"], 1), "cost": round(v["cost"], 2)}
         for k, v in other_type_stats.items()],
        key=lambda x: x["count"], reverse=True
    )
    top_other_operators = sorted(
        [{"name": k, "count": v} for k, v in other_operator_counts.items()],
        key=lambda x: x["count"], reverse=True
    )[:10]

    # ── Aggregates ────────────────────────────────────────────────────────────
    total_km = total_flight_km + total_car_km + total_other_km
    transport_breakdown: dict = defaultdict(int)
    transport_breakdown["flight"] = len(flights)
    transport_breakdown["car"] = len(car_trips)
    for ot in other_transports:
        transport_breakdown[ot.get("type") or "other"] += 1
    total_transports = len(flights) + len(car_trips) + len(other_transports)

    return {
        # Flights
        "totalFlights": len(flights),
        "totalFlightKm": round(total_flight_km, 1),
        "totalFlightMinutes": total_flight_min,
        "avgFlightKm": avg_flight_km,
        "avgFlightDuration": avg_flight_dur,
        "avgFlightCost": avg_flight_cost,
        "totalFlightCost": round(flight_costs_total, 2),
        "longestFlight": longest_flight_data,
        "mostExpensiveFlight": most_expensive_flight_data,
        "flightClasses": dict(flight_classes),
        "topAirlines": [{"name": a, "count": c} for a, c in top_airlines],
        "topAircraft": [{"name": a, "count": c} for a, c in top_aircraft],
        "mostFrequentRoute": {"route": most_frequent_route[0], "count": most_frequent_route[1]} if most_frequent_route else None,
        "topRoutes": [{"route": r, "count": c} for r, c in top_routes],
        "totalAirports": len(airport_data),
        "airports": sorted_airports,
        "topConnections": top_connections,
        # every flown pair, for the network map (topConnections stays the ranked top 20)
        "connections": [{"from": k[0], "to": k[1], "count": v} for k, v in connections.items()],
        "mostUsedAirport": most_used_airport,
        "flightsByYear": flights_by_year_list,
        # Cars
        "totalCarRentals": len(car_trips),
        "totalCarKm": round(total_car_km, 1),
        "avgCarKm": avg_car_km,
        "totalCarCost": round(total_car_cost, 2),
        "longestCarTrip": longest_car_trip,
        # Other
        "totalOther": len(other_transports),
        "totalOtherKm": round(total_other_km, 1),
        "totalOtherCost": round(total_other_cost, 2),
        "otherByType": other_by_type,
        "topOtherOperators": top_other_operators,
        # Aggregates
        "totalTransports": total_transports,
        "totalKm": round(total_km, 1),
        "transportBreakdown": dict(transport_breakdown),
    }


def calculate_airport_statistics(flights: list) -> dict:
    from collections import defaultdict

    airport_data: dict = {}
    connections: dict = defaultdict(int)

    for f in flights:
        from_info = f.get("from") or {}
        to_info = f.get("to") or {}
        from_code = from_info.get("airport")
        to_code = to_info.get("airport")

        for code, info in [(from_code, from_info), (to_code, to_info)]:
            if not code:
                continue
            if code not in airport_data:
                airport_data[code] = {
                    "code": code,
                    "city": info.get("city", ""),
                    "country": info.get("country", ""),
                    "coordinates": info.get("coordinates"),
                    "visits": 0,
                    "departures": 0,
                    "arrivals": 0,
                }
            airport_data[code]["visits"] += 1

        if from_code:
            airport_data[from_code]["departures"] += 1
        if to_code:
            airport_data[to_code]["arrivals"] += 1

        if from_code and to_code:
            key = tuple(sorted([from_code, to_code]))
            connections[key] += 1

    sorted_airports = sorted(airport_data.values(), key=lambda a: a["visits"], reverse=True)
    top_connections = sorted(
        [{"from": k[0], "to": k[1], "count": v} for k, v in connections.items()],
        key=lambda x: x["count"],
        reverse=True,
    )[:20]

    return {
        "airports": sorted_airports,
        "topConnections": top_connections,
        "totalFlights": len(flights),
    }
