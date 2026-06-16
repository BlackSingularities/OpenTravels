from typing import List
from collections import defaultdict
from datetime import date

from .currency_service import currency_service
from .expense_aggregator import build_all_expenses


def calculate_statistics(
    travels: list,
    flights: list,
    car_trips: list,
    other_transports: list,
    souvenirs: list,
    photos: list,
    all_transports: list | None = None,
) -> dict:
    all_countries: set = set()
    all_cities: set = set()
    total_days = 0

    for t in travels:
        for c in t.get("countries", []):
            all_countries.add(c)
        for miasto in t.get("odwiedzone_miasta", []):
            all_cities.add(f"{miasto.get('miasto', '')}, {miasto.get('kraj', '')}")
        start = t.get("startDate", "")
        end = t.get("endDate", "")
        if start and end:
            try:
                d = (date.fromisoformat(end) - date.fromisoformat(start)).days + 1
                total_days += max(d, 0)
            except Exception:
                pass

    # Flight stats
    total_flight_km = sum(f.get("distance", 0) or 0 for f in flights)
    total_flight_min = sum(f.get("duration", 0) or 0 for f in flights)
    total_car_km = sum(c.get("distance", 0) or 0 for c in car_trips)
    total_other_km = sum(t.get("distance", 0) or 0 for t in other_transports)
    total_km = total_flight_km + total_car_km + total_other_km

    transport_counts = defaultdict(int)
    transport_counts["flight"] = len(flights)
    for t in other_transports:
        transport_counts[t.get("type", "other")] += 1
    transport_counts["car"] = len(car_trips)

    # Airport stats
    airport_visits = defaultdict(int)
    for f in flights:
        from_airport = f.get("from", {}).get("airport")
        to_airport = f.get("to", {}).get("airport")
        if from_airport:
            airport_visits[from_airport] += 1
        if to_airport:
            airport_visits[to_airport] += 1

    top_airports = sorted(airport_visits.items(), key=lambda x: x[1], reverse=True)[:10]

    # Expenses
    expenses = build_all_expenses(travels, flights, car_trips, other_transports, souvenirs)
    total_pln = sum(e.get("amountPln", 0) or 0 for e in expenses)
    by_category = defaultdict(float)
    by_travel: dict = defaultdict(float)
    for e in expenses:
        by_category[e["category"]] += e.get("amountPln", 0) or 0
        by_travel[e["travelId"]] += e.get("amountPln", 0) or 0

    avg_per_day = round(total_pln / total_days, 2) if total_days > 0 else 0

    # Photos
    camera_counts = defaultdict(int)
    for p in photos:
        cam = p.get("camera", "Nieznany")
        camera_counts[cam] += 1

    # Countries + continents
    continent_map = {
        "Polska": "Europa", "Włochy": "Europa", "Malta": "Europa", "Niemcy": "Europa",
        "Austria": "Europa", "Czechy": "Europa", "Bułgaria": "Europa", "Cypr": "Europa",
        "Portugalia": "Europa", "Chorwacja": "Europa", "Francja": "Europa",
        "Japonia": "Azja", "Australia": "Australia i Oceania",
        "Zjednoczone Emiraty Arabskie": "Azja", "Iran": "Azja", "Turcja": "Azja",
        "USA": "Ameryka Północna", "Kanada": "Ameryka Północna",
        "Meksyk": "Ameryka Północna", "Kuba": "Ameryka Środkowa i Karaiby",
        "Tajlandia": "Azja", "Singapur": "Azja", "Indie": "Azja",
    }
    continents = defaultdict(list)
    for country in all_countries:
        cont = continent_map.get(country, "Inne")
        continents[cont].append(country)

    # Cities per country
    cities_by_country = defaultdict(list)
    for t in travels:
        for miasto in t.get("odwiedzone_miasta", []):
            kraj = miasto.get("kraj", "")
            miasto_name = miasto.get("miasto", "")
            if kraj and miasto_name and miasto_name not in cities_by_country[kraj]:
                cities_by_country[kraj].append(miasto_name)

    # Records
    longest_travel = max(travels, key=lambda t: (
        (date.fromisoformat(t["endDate"]) - date.fromisoformat(t["startDate"])).days
        if t.get("startDate") and t.get("endDate") else 0
    ), default=None)
    most_expensive = max(
        by_travel.items(), key=lambda x: x[1], default=(None, 0)
    )

    # Top countries by visit count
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
                d = (date.fromisoformat(t["endDate"]) - date.fromisoformat(t["startDate"])).days + 1
                for c in t.get("countries", []):
                    country_days[c] += max(d, 0)
            except Exception:
                pass
    top_countries_list = sorted(
        [{"name": c, "visits": country_visits[c], "totalDays": country_days[c], "lastVisit": country_last.get(c)} for c in country_visits],
        key=lambda x: (x["totalDays"], x["visits"]),
        reverse=True
    )[:5]

    # Longest travels
    def _travel_days(t: dict) -> int:
        if not t.get("startDate") or not t.get("endDate"):
            return 0
        try:
            return max(0, (date.fromisoformat(t["endDate"]) - date.fromisoformat(t["startDate"])).days + 1)
        except Exception:
            return 0

    longest_travels_list = sorted(travels, key=_travel_days, reverse=True)[:5]
    longest_travels_out = [
        {
            "id": t.get("id"),
            "name": t.get("name"),
            "startDate": t.get("startDate"),
            "endDate": t.get("endDate"),
            "countries": t.get("countries", []),
            "daysTotal": _travel_days(t),
        }
        for t in longest_travels_list if _travel_days(t) > 0
    ]

    # Continent stats
    continent_stats_map: dict = defaultdict(lambda: {"countries": set(), "travels": set(), "totalDays": 0, "totalExpenses": 0.0, "totalPhotos": 0})
    photo_by_travel: dict = defaultdict(int)
    for p in photos:
        tid = p.get("travelId")
        if tid:
            photo_by_travel[tid] += 1
    expense_by_travel = {k: v for k, v in by_travel.items()}
    for t in travels:
        cont_for_countries = set()
        for c in t.get("countries", []):
            cont = continent_map.get(c, "Inne")
            continent_stats_map[cont]["countries"].add(c)
            continent_stats_map[cont]["travels"].add(t.get("id"))
            cont_for_countries.add(cont)
        if t.get("startDate") and t.get("endDate"):
            try:
                d = max(0, (date.fromisoformat(t["endDate"]) - date.fromisoformat(t["startDate"])).days + 1)
                for cont in cont_for_countries:
                    continent_stats_map[cont]["totalDays"] += d
                    continent_stats_map[cont]["totalExpenses"] += expense_by_travel.get(t.get("id"), 0.0) / max(len(cont_for_countries), 1)
                    continent_stats_map[cont]["totalPhotos"] += photo_by_travel.get(t.get("id"), 0)
            except Exception:
                pass

    continent_stats_out = [
        {
            "name": k,
            "countriesCount": len(v["countries"]),
            "travels": len(v["travels"]),
            "totalDays": v["totalDays"],
            "totalExpenses": round(v["totalExpenses"], 0),
            "totalPhotos": v["totalPhotos"],
        }
        for k, v in continent_stats_map.items() if v["travels"]
    ]
    continent_stats_out.sort(key=lambda x: x["totalDays"], reverse=True)

    return {
        "general": {
            "totalTravels": len(travels),
            "totalCountries": len(all_countries),
            "totalCities": len(all_cities),
            "totalDays": total_days,
            "totalDistanceKm": round(total_km, 1),
            "totalSouvenirs": len(souvenirs),
        },
        "transport": {
            "totalFlights": len(flights),
            "totalFlightKm": round(total_flight_km, 1),
            "totalFlightMinutes": total_flight_min,
            "totalCarKm": round(total_car_km, 1),
            "topAirports": [{"code": a, "visits": v} for a, v in top_airports],
            "breakdown": dict(transport_counts),
        },
        "financial": {
            "totalPln": round(total_pln, 2),
            "byCategory": {k: round(v, 2) for k, v in by_category.items()},
            "byTravel": {k: round(v, 2) for k, v in by_travel.items()},
            "avgPerDay": avg_per_day,
        },
        "locations": {
            "countries": sorted(all_countries),
            "continents": {k: sorted(v) for k, v in continents.items()},
            "citiesByCountry": {k: sorted(v) for k, v in cities_by_country.items()},
        },
        "photos": {
            "total": len(photos),
            "byCameras": dict(camera_counts),
        },
        "records": {
            "longestTravel": {"id": longest_travel["id"], "name": longest_travel["name"]} if longest_travel else None,
            "mostExpensiveTravel": {"id": most_expensive[0], "amountPln": round(most_expensive[1], 2)} if most_expensive[0] else None,
        },
        "dashboard": {
            "topCountries": top_countries_list,
            "longestTravels": longest_travels_out,
            "continentStats": continent_stats_out,
        },
    }


def calculate_airport_statistics(flights: list) -> dict:
    from collections import defaultdict

    airport_data: dict = {}
    connections = defaultdict(int)

    for f in flights:
        from_info = f.get("from", {})
        to_info = f.get("to", {})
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
