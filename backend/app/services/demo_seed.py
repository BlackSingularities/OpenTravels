"""
Seed demo user and sample travels data.
Called once at startup; idempotent (checks if demo user already has data).
"""
import json
from ..database import db
from .user_service import get_demo_user, create_demo_user

# ── Travel JSON blobs ─────────────────────────────────────────────────────────

TRAVELS = [
    {
        "id": "demo-japonia-2024",
        "name": "Japonia 2024",
        "description": "Trzy tygodnie w kraju kwitnącej wiśni — Tokio, Kioto i Osaka. Shinkansen, świątynie, street food i neon lights.",
        "startDate": "2024-03-20",
        "endDate": "2024-04-04",
        "countries": ["Japonia"],
        "tags": ["azja", "kultura", "street food", "bullet train"],
        "odwiedzone_miasta": [
            {"miasto": "Tokio", "kraj": "Japonia", "daty": ["2024-03-20", "2024-03-25"]},
            {"miasto": "Kioto", "kraj": "Japonia", "daty": ["2024-03-25", "2024-03-30"]},
            {"miasto": "Osaka", "kraj": "Japonia", "daty": ["2024-03-30", "2024-04-03"]},
        ],
        "accommodation": [
            {
                "name": "Shinjuku Granbell Hotel",
                "city": "Tokio", "country": "Japonia",
                "checkIn": "2024-03-20T15:00:00", "checkOut": "2024-03-25T11:00:00",
                "price": 1200, "currency": "PLN",
                "beds": 2, "wifi": True, "airConditioning": True, "elevator": True,
                "floor": 8, "checkInType": "Recepcja",
                "usługodawca": "Booking",
            },
            {
                "name": "Gion Hatanaka Ryokan",
                "city": "Kioto", "country": "Japonia",
                "checkIn": "2024-03-25T15:00:00", "checkOut": "2024-03-30T11:00:00",
                "price": 1800, "currency": "PLN",
                "beds": 2, "wifi": True, "airConditioning": True,
                "checkInType": "Recepcja",
                "usługodawca": "Booking",
            },
            {
                "name": "Cross Hotel Osaka",
                "city": "Osaka", "country": "Japonia",
                "checkIn": "2024-03-30T15:00:00", "checkOut": "2024-04-03T11:00:00",
                "price": 900, "currency": "PLN",
                "beds": 2, "wifi": True, "airConditioning": True, "elevator": True,
                "checkInType": "Recepcja",
                "usługodawca": "Airbnb",
            },
        ],
    },
    {
        "id": "demo-toskania-2023",
        "name": "Toskania 2023",
        "description": "Road trip przez serce Włoch — Florencja, Siena i Piza. Wino, pasta i zachodząco słońce nad cyprysami.",
        "startDate": "2023-07-08",
        "endDate": "2023-07-21",
        "countries": ["Włochy"],
        "tags": ["roadtrip", "włochy", "wino", "historia"],
        "odwiedzone_miasta": [
            {"miasto": "Rzym", "kraj": "Włochy", "daty": ["2023-07-08", "2023-07-09"]},
            {"miasto": "Florencja", "kraj": "Włochy", "daty": ["2023-07-09", "2023-07-14"]},
            {"miasto": "Siena", "kraj": "Włochy", "daty": ["2023-07-14", "2023-07-17"]},
            {"miasto": "Piza", "kraj": "Włochy", "daty": ["2023-07-17", "2023-07-20"]},
        ],
        "accommodation": [
            {
                "name": "Hotel Davanzati",
                "city": "Florencja", "country": "Włochy",
                "checkIn": "2023-07-09T14:00:00", "checkOut": "2023-07-14T11:00:00",
                "price": 1650, "currency": "PLN",
                "beds": 2, "wifi": True, "airConditioning": True,
                "checkInType": "Recepcja",
                "usługodawca": "Booking",
            },
            {
                "name": "Agriturismo Podere San Lorenzo",
                "city": "Siena", "country": "Włochy",
                "checkIn": "2023-07-14T16:00:00", "checkOut": "2023-07-20T10:00:00",
                "price": 1440, "currency": "PLN",
                "beds": 2, "wifi": True, "airConditioning": True, "balcony": True,
                "checkInType": "Kod do drzwi",
                "usługodawca": "Airbnb",
            },
        ],
    },
    {
        "id": "demo-nowy-jork-2023",
        "name": "Nowy Jork 2023",
        "description": "Tydzień w mieście, które nigdy nie śpi. Central Park, Brooklyn Bridge, jazz w Village i pizza na Manhattanie.",
        "startDate": "2023-10-05",
        "endDate": "2023-10-13",
        "countries": ["USA"],
        "tags": ["usa", "metropolia", "muzea", "jazz"],
        "odwiedzone_miasta": [
            {"miasto": "Nowy Jork", "kraj": "USA", "daty": ["2023-10-05", "2023-10-13"]},
        ],
        "accommodation": [
            {
                "name": "The Pod 51",
                "city": "Nowy Jork", "country": "USA",
                "checkIn": "2023-10-05T15:00:00", "checkOut": "2023-10-13T12:00:00",
                "price": 3200, "currency": "PLN",
                "beds": 2, "wifi": True, "airConditioning": True, "elevator": True,
                "floor": 5,
                "checkInType": "Recepcja",
                "usługodawca": "Booking",
            },
        ],
    },
    {
        "id": "demo-tajlandia-2022",
        "name": "Tajlandia 2022",
        "description": "Dwa tygodnie w Azji Południowo-Wschodniej — bazar Chatuchak, świątynie Chiang Mai i plaże Koh Samui.",
        "startDate": "2022-01-15",
        "endDate": "2022-01-29",
        "countries": ["Tajlandia"],
        "tags": ["azja", "plaże", "street food", "świątynie", "egzotyka"],
        "odwiedzone_miasta": [
            {"miasto": "Bangkok", "kraj": "Tajlandia", "daty": ["2022-01-15", "2022-01-20"]},
            {"miasto": "Koh Samui", "kraj": "Tajlandia", "daty": ["2022-01-20", "2022-01-25"]},
            {"miasto": "Chiang Mai", "kraj": "Tajlandia", "daty": ["2022-01-25", "2022-01-28"]},
        ],
        "accommodation": [
            {
                "name": "Novotel Bangkok Silom Road",
                "city": "Bangkok", "country": "Tajlandia",
                "checkIn": "2022-01-15T14:00:00", "checkOut": "2022-01-20T12:00:00",
                "price": 900, "currency": "PLN",
                "beds": 2, "wifi": True, "airConditioning": True, "elevator": True,
                "checkInType": "Recepcja",
                "usługodawca": "Booking",
            },
            {
                "name": "Samui Palm Beach Resort",
                "city": "Koh Samui", "country": "Tajlandia",
                "checkIn": "2022-01-20T14:00:00", "checkOut": "2022-01-25T11:00:00",
                "price": 1350, "currency": "PLN",
                "beds": 2, "wifi": True, "airConditioning": True, "balcony": True,
                "checkInType": "Recepcja",
                "usługodawca": "Booking",
            },
            {
                "name": "Nimman Mai Design Hotel",
                "city": "Chiang Mai", "country": "Tajlandia",
                "checkIn": "2022-01-25T15:00:00", "checkOut": "2022-01-28T12:00:00",
                "price": 420, "currency": "PLN",
                "beds": 2, "wifi": True, "airConditioning": True,
                "checkInType": "Recepcja",
                "usługodawca": "Airbnb",
            },
        ],
    },
    {
        "id": "demo-czechy-austria-2023",
        "name": "Czechy i Austria 2023",
        "description": "Wielkanocny trip do sąsiadów — czeskie piwo i praski zamek, potem wiedeńskie Sachertorte i Albertina.",
        "startDate": "2023-04-07",
        "endDate": "2023-04-14",
        "countries": ["Czechy", "Austria"],
        "tags": ["europa", "kultura", "historia", "weekend"],
        "odwiedzone_miasta": [
            {"miasto": "Praga", "kraj": "Czechy", "daty": ["2023-04-07", "2023-04-10"]},
            {"miasto": "Wiedeń", "kraj": "Austria", "daty": ["2023-04-10", "2023-04-14"]},
        ],
        "accommodation": [
            {
                "name": "Hotel Maximilian Prague",
                "city": "Praga", "country": "Czechy",
                "checkIn": "2023-04-07T15:00:00", "checkOut": "2023-04-10T11:00:00",
                "price": 660, "currency": "PLN",
                "beds": 2, "wifi": True, "airConditioning": True, "elevator": True,
                "checkInType": "Recepcja",
                "usługodawca": "Booking",
            },
            {
                "name": "Hotel Das Tyrol Vienna",
                "city": "Wiedeń", "country": "Austria",
                "checkIn": "2023-04-10T14:00:00", "checkOut": "2023-04-14T11:00:00",
                "price": 1120, "currency": "PLN",
                "beds": 2, "wifi": True, "airConditioning": True,
                "checkInType": "Recepcja",
                "usługodawca": "Booking",
            },
        ],
    },
]

# ── Flights ───────────────────────────────────────────────────────────────────

FLIGHTS = [
    # Japonia
    {
        "id": "demo-flight-waw-nrt",
        "travelId": "demo-japonia-2024",
        "from": {"airport": "WAW", "city": "Warszawa", "coordinates": [52.1657, 20.9671]},
        "to": {"airport": "NRT", "city": "Tokio", "coordinates": [35.7720, 140.3929]},
        "airline": "LOT", "flightNumber": "LO085",
        "departureTime": "2024-03-20T12:30:00",
        "arrivalTime": "2024-03-21T08:15:00",
        "duration": 645, "distance": 8800,
        "price": "1890.00", "currency": "PLN", "pricePln": 1890,
    },
    {
        "id": "demo-flight-kix-waw",
        "travelId": "demo-japonia-2024",
        "from": {"airport": "KIX", "city": "Osaka", "coordinates": [34.4269, 135.2440]},
        "to": {"airport": "WAW", "city": "Warszawa", "coordinates": [52.1657, 20.9671]},
        "airline": "LOT", "flightNumber": "LO086",
        "departureTime": "2024-04-04T10:00:00",
        "arrivalTime": "2024-04-04T17:45:00",
        "duration": 765, "distance": 8650,
        "price": "1890.00", "currency": "PLN", "pricePln": 1890,
    },
    # Toskania
    {
        "id": "demo-flight-waw-fco",
        "travelId": "demo-toskania-2023",
        "from": {"airport": "WAW", "city": "Warszawa", "coordinates": [52.1657, 20.9671]},
        "to": {"airport": "FCO", "city": "Rzym", "coordinates": [41.8003, 12.2389]},
        "airline": "Ryanair", "flightNumber": "FR4521",
        "departureTime": "2023-07-08T06:45:00",
        "arrivalTime": "2023-07-08T09:30:00",
        "duration": 165, "distance": 1740,
        "price": "280.00", "currency": "PLN", "pricePln": 280,
    },
    {
        "id": "demo-flight-flr-waw",
        "travelId": "demo-toskania-2023",
        "from": {"airport": "FLR", "city": "Florencja", "coordinates": [43.8099, 11.2051]},
        "to": {"airport": "WAW", "city": "Warszawa", "coordinates": [52.1657, 20.9671]},
        "airline": "Ryanair", "flightNumber": "FR4522",
        "departureTime": "2023-07-21T07:15:00",
        "arrivalTime": "2023-07-21T10:30:00",
        "duration": 195, "distance": 1650,
        "price": "310.00", "currency": "PLN", "pricePln": 310,
    },
    # Nowy Jork
    {
        "id": "demo-flight-waw-jfk",
        "travelId": "demo-nowy-jork-2023",
        "from": {"airport": "WAW", "city": "Warszawa", "coordinates": [52.1657, 20.9671]},
        "to": {"airport": "JFK", "city": "Nowy Jork", "coordinates": [40.6397, -73.7789]},
        "airline": "LOT", "flightNumber": "LO005",
        "departureTime": "2023-10-05T11:00:00",
        "arrivalTime": "2023-10-05T14:30:00",
        "duration": 570, "distance": 7200,
        "price": "2450.00", "currency": "PLN", "pricePln": 2450,
    },
    {
        "id": "demo-flight-jfk-waw",
        "travelId": "demo-nowy-jork-2023",
        "from": {"airport": "JFK", "city": "Nowy Jork", "coordinates": [40.6397, -73.7789]},
        "to": {"airport": "WAW", "city": "Warszawa", "coordinates": [52.1657, 20.9671]},
        "airline": "LOT", "flightNumber": "LO006",
        "departureTime": "2023-10-13T18:00:00",
        "arrivalTime": "2023-10-14T10:00:00",
        "duration": 540, "distance": 7200,
        "price": "2450.00", "currency": "PLN", "pricePln": 2450,
    },
    # Tajlandia
    {
        "id": "demo-flight-waw-bkk",
        "travelId": "demo-tajlandia-2022",
        "from": {"airport": "WAW", "city": "Warszawa", "coordinates": [52.1657, 20.9671]},
        "to": {"airport": "BKK", "city": "Bangkok", "coordinates": [13.6811, 100.7474]},
        "airline": "Turkish Airlines", "flightNumber": "TK783",
        "departureTime": "2022-01-15T08:30:00",
        "arrivalTime": "2022-01-15T23:45:00",
        "duration": 795, "distance": 8700,
        "price": "1780.00", "currency": "PLN", "pricePln": 1780,
    },
    {
        "id": "demo-flight-bkk-hnl-waw",
        "travelId": "demo-tajlandia-2022",
        "from": {"airport": "BKK", "city": "Bangkok", "coordinates": [13.6811, 100.7474]},
        "to": {"airport": "WAW", "city": "Warszawa", "coordinates": [52.1657, 20.9671]},
        "airline": "Turkish Airlines", "flightNumber": "TK784",
        "departureTime": "2022-01-29T01:30:00",
        "arrivalTime": "2022-01-29T08:45:00",
        "duration": 735, "distance": 8700,
        "price": "1780.00", "currency": "PLN", "pricePln": 1780,
    },
    {
        "id": "demo-flight-bkk-ush",
        "travelId": "demo-tajlandia-2022",
        "from": {"airport": "BKK", "city": "Bangkok", "coordinates": [13.6811, 100.7474]},
        "to": {"airport": "USM", "city": "Koh Samui", "coordinates": [9.5130, 100.0136]},
        "airline": "Bangkok Airways", "flightNumber": "PG139",
        "departureTime": "2022-01-20T09:15:00",
        "arrivalTime": "2022-01-20T10:25:00",
        "duration": 70, "distance": 780,
        "price": "480.00", "currency": "PLN", "pricePln": 480,
    },
    {
        "id": "demo-flight-ush-cnx",
        "travelId": "demo-tajlandia-2022",
        "from": {"airport": "USM", "city": "Koh Samui", "coordinates": [9.5130, 100.0136]},
        "to": {"airport": "CNX", "city": "Chiang Mai", "coordinates": [18.7676, 98.9626]},
        "airline": "Bangkok Airways", "flightNumber": "PG246",
        "departureTime": "2022-01-25T14:30:00",
        "arrivalTime": "2022-01-25T16:20:00",
        "duration": 110, "distance": 1050,
        "price": "520.00", "currency": "PLN", "pricePln": 520,
    },
]

# ── Other transports (train, bus, ferry, tuk-tuk) ─────────────────────────────

OTHER_TRANSPORTS = [
    # Japonia — Shinkansen
    {
        "id": "demo-train-tokyo-kyoto",
        "type": "train",
        "travelId": "demo-japonia-2024",
        "from": "Tokio", "to": "Kioto",
        "fromCoordinates": [35.6812, 139.7671],
        "toCoordinates": [35.0116, 135.7681],
        "departureTime": "2024-03-25T10:00:00",
        "duration": 135, "distance": 513,
        "price": "140.00", "currency": "USD", "pricePln": 558,
    },
    {
        "id": "demo-train-kyoto-osaka",
        "type": "train",
        "travelId": "demo-japonia-2024",
        "from": "Kioto", "to": "Osaka",
        "fromCoordinates": [35.0116, 135.7681],
        "toCoordinates": [34.6937, 135.5023],
        "departureTime": "2024-03-30T10:30:00",
        "duration": 15, "distance": 75,
        "price": "18.00", "currency": "USD", "pricePln": 72,
    },
    # Toskania — Car rental
    {
        "id": "demo-car-fco-florence",
        "type": "car",
        "travelId": "demo-toskania-2023",
        "from": "Rzym (FCO)", "to": "Florencja",
        "fromCoordinates": [41.8003, 12.2389],
        "toCoordinates": [43.7696, 11.2558],
        "departureTime": "2023-07-08T11:00:00",
        "duration": 180, "distance": 277,
        "price": "0", "currency": "PLN", "pricePln": 0,
    },
    {
        "id": "demo-car-florence-siena",
        "type": "car",
        "travelId": "demo-toskania-2023",
        "from": "Florencja", "to": "Siena",
        "fromCoordinates": [43.7696, 11.2558],
        "toCoordinates": [43.3186, 11.3307],
        "departureTime": "2023-07-14T10:00:00",
        "duration": 75, "distance": 72,
        "price": "0", "currency": "PLN", "pricePln": 0,
    },
    {
        "id": "demo-car-siena-pisa",
        "type": "car",
        "travelId": "demo-toskania-2023",
        "from": "Siena", "to": "Piza",
        "fromCoordinates": [43.3186, 11.3307],
        "toCoordinates": [43.7228, 10.4017],
        "departureTime": "2023-07-17T09:00:00",
        "duration": 90, "distance": 98,
        "price": "0", "currency": "PLN", "pricePln": 0,
    },
    {
        "id": "demo-car-pisa-flr",
        "type": "car",
        "travelId": "demo-toskania-2023",
        "from": "Piza", "to": "Florencja (FLR)",
        "fromCoordinates": [43.7228, 10.4017],
        "toCoordinates": [43.8099, 11.2051],
        "departureTime": "2023-07-20T16:00:00",
        "duration": 60, "distance": 87,
        "price": "0", "currency": "PLN", "pricePln": 0,
    },
    # Nowy Jork — metro & taxi
    {
        "id": "demo-metro-jfk-manhattan",
        "type": "bus",
        "travelId": "demo-nowy-jork-2023",
        "from": "JFK Airport", "to": "Midtown Manhattan",
        "fromCoordinates": [40.6397, -73.7789],
        "toCoordinates": [40.7549, -73.9840],
        "departureTime": "2023-10-05T15:30:00",
        "duration": 75, "distance": 26,
        "price": "18.00", "currency": "USD", "pricePln": 76,
    },
    # Tajlandia — tuk-tuk i ferry
    {
        "id": "demo-tuktuk-bkk",
        "type": "tuk-tuk",
        "travelId": "demo-tajlandia-2022",
        "from": "Khao San Road", "to": "Wat Phra Kaew",
        "fromCoordinates": [13.7606, 100.4972],
        "toCoordinates": [13.7516, 100.4928],
        "departureTime": "2022-01-16T09:00:00",
        "duration": 15, "distance": 3,
        "price": "40.00", "currency": "THB", "pricePln": 5,
    },
    # Czechy/Austria — bus + train
    {
        "id": "demo-bus-waw-prague",
        "type": "bus",
        "travelId": "demo-czechy-austria-2023",
        "from": "Warszawa", "to": "Praga",
        "fromCoordinates": [52.2297, 21.0122],
        "toCoordinates": [50.0755, 14.4378],
        "departureTime": "2023-04-07T07:00:00",
        "duration": 480, "distance": 660,
        "price": "89.00", "currency": "PLN", "pricePln": 89,
    },
    {
        "id": "demo-bus-prague-vienna",
        "type": "bus",
        "travelId": "demo-czechy-austria-2023",
        "from": "Praga", "to": "Wiedeń",
        "fromCoordinates": [50.0755, 14.4378],
        "toCoordinates": [48.2082, 16.3738],
        "departureTime": "2023-04-10T09:30:00",
        "duration": 255, "distance": 330,
        "price": "25.00", "currency": "EUR", "pricePln": 115,
    },
    {
        "id": "demo-train-vienna-waw",
        "type": "train",
        "travelId": "demo-czechy-austria-2023",
        "from": "Wiedeń", "to": "Warszawa",
        "fromCoordinates": [48.2082, 16.3738],
        "toCoordinates": [52.2297, 21.0122],
        "departureTime": "2023-04-14T11:30:00",
        "duration": 480, "distance": 730,
        "price": "189.00", "currency": "PLN", "pricePln": 189,
    },
]

# ── Souvenirs ─────────────────────────────────────────────────────────────────

SOUVENIRS = [
    # Japonia
    {"id": "demo-sv-jp-1", "travelId": "demo-japonia-2024", "name": "Wachlarz z jedwabiu", "type": "rękodzieło", "price": 35, "currency": "USD", "pricePln": 140, "location": "Kioto"},
    {"id": "demo-sv-jp-2", "travelId": "demo-japonia-2024", "name": "Figurka maneki-neko", "type": "figurka", "price": 20, "currency": "USD", "pricePln": 80, "location": "Tokio"},
    {"id": "demo-sv-jp-3", "travelId": "demo-japonia-2024", "name": "Herbata matcha premium", "type": "jedzenie", "price": 28, "currency": "USD", "pricePln": 112, "location": "Kioto"},
    {"id": "demo-sv-jp-4", "travelId": "demo-japonia-2024", "name": "Kimono dziecięce", "type": "odzież", "price": 65, "currency": "USD", "pricePln": 260, "location": "Osaka"},
    # Toskania
    {"id": "demo-sv-it-1", "travelId": "demo-toskania-2023", "name": "Chianti Classico 2019", "type": "alkohol", "price": 28, "currency": "EUR", "pricePln": 130, "location": "Siena"},
    {"id": "demo-sv-it-2", "travelId": "demo-toskania-2023", "name": "Ceramika z Florencji", "type": "rękodzieło", "price": 45, "currency": "EUR", "pricePln": 208, "location": "Florencja"},
    {"id": "demo-sv-it-3", "travelId": "demo-toskania-2023", "name": "Truflowy oliwa z oliwek", "type": "jedzenie", "price": 22, "currency": "EUR", "pricePln": 102, "location": "Siena"},
    # Nowy Jork
    {"id": "demo-sv-ny-1", "travelId": "demo-nowy-jork-2023", "name": "I ❤️ NY t-shirt", "type": "odzież", "price": 18, "currency": "USD", "pricePln": 75, "location": "Nowy Jork"},
    {"id": "demo-sv-ny-2", "travelId": "demo-nowy-jork-2023", "name": "Kubek MoMA", "type": "kubek", "price": 24, "currency": "USD", "pricePln": 100, "location": "Nowy Jork"},
    # Tajlandia
    {"id": "demo-sv-th-1", "travelId": "demo-tajlandia-2022", "name": "Jedwabny szalik", "type": "odzież", "price": 800, "currency": "THB", "pricePln": 96, "location": "Bangkok"},
    {"id": "demo-sv-th-2", "travelId": "demo-tajlandia-2022", "name": "Posążek Buddy z brązu", "type": "figurka", "price": 1200, "currency": "THB", "pricePln": 144, "location": "Chiang Mai"},
    {"id": "demo-sv-th-3", "travelId": "demo-tajlandia-2022", "name": "Tajska herbata", "type": "jedzenie", "price": 350, "currency": "THB", "pricePln": 42, "location": "Chiang Mai"},
    {"id": "demo-sv-th-4", "travelId": "demo-tajlandia-2022", "name": "Słoń rzeźbiony w drewnie", "type": "figurka", "price": 600, "currency": "THB", "pricePln": 72, "location": "Chiang Mai"},
    {"id": "demo-sv-th-5", "travelId": "demo-tajlandia-2022", "name": "Olej kokosowy premium", "type": "kosmetyki", "price": 280, "currency": "THB", "pricePln": 34, "location": "Koh Samui"},
    # Czechy/Austria
    {"id": "demo-sv-cz-1", "travelId": "demo-czechy-austria-2023", "name": "Szkło czeskie — zestaw kieliszków", "type": "rękodzieło", "price": 850, "currency": "CZK", "pricePln": 165, "location": "Praga"},
    {"id": "demo-sv-at-1", "travelId": "demo-czechy-austria-2023", "name": "Sachertorte (oryginalne opakowanie)", "type": "jedzenie", "price": 38, "currency": "EUR", "pricePln": 175, "location": "Wiedeń"},
]


# ── Main seed function ─────────────────────────────────────────────────────────

def seed_demo() -> None:
    demo = get_demo_user()
    if demo is None:
        demo = create_demo_user()

    uid = demo.id

    # Check if already seeded
    with db() as conn:
        count = conn.execute("SELECT COUNT(*) FROM travels WHERE user_id=?", (uid,)).fetchone()[0]
        if count > 0:
            return

        # Insert travels
        for t in TRAVELS:
            conn.execute(
                "INSERT OR IGNORE INTO travels (id, user_id, data) VALUES (?,?,?)",
                (t["id"], uid, json.dumps(t, ensure_ascii=False))
            )

        # Insert flights
        for f in FLIGHTS:
            conn.execute(
                "INSERT OR IGNORE INTO flights (id, user_id, travel_id, data) VALUES (?,?,?,?)",
                (f["id"], uid, f["travelId"], json.dumps(f, ensure_ascii=False))
            )

        # Insert other transports
        for tr in OTHER_TRANSPORTS:
            if tr.get("type") == "car":
                conn.execute(
                    "INSERT OR IGNORE INTO car_trips (id, user_id, travel_id, data) VALUES (?,?,?,?)",
                    (tr["id"], uid, tr["travelId"], json.dumps(tr, ensure_ascii=False))
                )
            else:
                conn.execute(
                    "INSERT OR IGNORE INTO other_transports (id, user_id, travel_id, data) VALUES (?,?,?,?)",
                    (tr["id"], uid, tr["travelId"], json.dumps(tr, ensure_ascii=False))
                )

        # Insert souvenirs
        for sv in SOUVENIRS:
            conn.execute(
                "INSERT OR IGNORE INTO souvenirs (id, user_id, travel_id, data) VALUES (?,?,?,?)",
                (sv["id"], uid, sv["travelId"], json.dumps(sv, ensure_ascii=False))
            )
