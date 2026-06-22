"""
Seed demo user and sample travels data.
Called once at startup; idempotent via version check.
"""
import json
from ..database import db
from .user_service import get_demo_user, create_demo_user

SEED_VERSION = "3"  # bump to force re-seed


def _p(photo_id: str, w: int = 900, h: int = 600) -> str:
    return f"https://images.unsplash.com/photo-{photo_id}?w={w}&h={h}&q=80&auto=format&fit=crop"


TRAVELS = [
    {
        "id": "demo-japonia-2024",
        "name": "Japonia 2024",
        "description": "Trzy tygodnie w kraju kwitnącej wiśni — Tokio, Kioto i Osaka. Shinkansen, świątynie, street food i neon lights. Podróż, która zmieniła moje spojrzenie na organizację przestrzeni miejskiej.",
        "startDate": "2024-03-20",
        "endDate": "2024-04-04",
        "countries": ["Japonia"],
        "tags": ["azja", "kultura", "street food", "bullet train", "sakura"],
        "coverImage": _p("1540959733332-eab4deabeeaf"),
        "odwiedzone_miasta": [
            {"miasto": "Tokio", "kraj": "Japonia", "daty": ["2024-03-20", "2024-03-25"]},
            {"miasto": "Kioto", "kraj": "Japonia", "daty": ["2024-03-25", "2024-03-30"]},
            {"miasto": "Osaka", "kraj": "Japonia", "daty": ["2024-03-30", "2024-04-03"]},
        ],
        "timeline": [
            {
                "date": "2024-03-20",
                "title": "Lądowanie w Tokio",
                "description": "Przylot do Narita po 11h lotu. Pierwsze wrażenia — cisza, porządek i automaty z kawą dosłownie wszędzie.",
                "photos": [_p("1503899036084-c55cdd92da26"), _p("1540959733332-eab4deabeeaf")],
                "location": "Tokio, Japonia",
            },
            {
                "date": "2024-03-21",
                "title": "Shibuya i Harajuku",
                "description": "Słynne skrzyżowanie Shibuya Crossing, Takeshita Street i wieczorny spacer wzdłuż neonów.",
                "photos": [_p("1542051841857-5f90071e7989"), _p("1493976040374-85c8e12f0c0e")],
                "location": "Tokio, Japonia",
            },
            {
                "date": "2024-03-22",
                "title": "Senso-ji i Akihabara",
                "description": "Świątynia Senso-ji w Asakusa — sakura właśnie kwitła. Po południu elektroniczne szaleństwo w Akihabarze.",
                "photos": [_p("1528360983277-13d401cdc186"), _p("1590559899731-a382839e5549")],
                "location": "Tokio, Japonia",
            },
            {
                "date": "2024-03-25",
                "title": "Shinkansen do Kioto",
                "description": "Podróż Shinkansen Nozomi — 513 km w 2h 15min. Widok na Fuji przez okno.",
                "photos": [_p("1545569341-9eb8b30979d9")],
                "location": "Kioto, Japonia",
            },
            {
                "date": "2024-03-26",
                "title": "Fushimi Inari i Gion",
                "description": "Tysiące torii na górze Inari i wieczorny spacer przez dzielnicę gejsz Gion.",
                "photos": [_p("1528360983277-13d401cdc186"), _p("1493976040374-85c8e12f0c0e")],
                "location": "Kioto, Japonia",
            },
            {
                "date": "2024-03-30",
                "title": "Osaka — jedzenie i zamek",
                "description": "Takoyaki, okonomiyaki i ramen — Osaka to gastronomiczna stolica Japonii. Zamek Osaka w zachodnim słońcu.",
                "photos": [_p("1610543657811-feef44d8e7d0"), _p("1573397664877-c82706e18b91")],
                "location": "Osaka, Japonia",
            },
        ],
        "accommodation": [
            {
                "name": "Shinjuku Granbell Hotel",
                "city": "Tokio", "country": "Japonia",
                "checkIn": "2024-03-20T15:00:00", "checkOut": "2024-03-25T11:00:00",
                "price": 1200, "currency": "PLN", "pricePln": 1200,
                "beds": 2, "wifi": True, "airConditioning": True, "elevator": True,
                "floor": 8, "checkInType": "Recepcja", "usługodawca": "Booking",
                "photos": [_p("1631049307264-da0ec9d70304")],
            },
            {
                "name": "Gion Hatanaka Ryokan",
                "city": "Kioto", "country": "Japonia",
                "checkIn": "2024-03-25T15:00:00", "checkOut": "2024-03-30T11:00:00",
                "price": 1800, "currency": "PLN", "pricePln": 1800,
                "beds": 2, "wifi": True, "airConditioning": True,
                "checkInType": "Recepcja", "usługodawca": "Booking",
                "photos": [_p("1557804506-669a67965ba0")],
            },
            {
                "name": "Cross Hotel Osaka",
                "city": "Osaka", "country": "Japonia",
                "checkIn": "2024-03-30T15:00:00", "checkOut": "2024-04-03T11:00:00",
                "price": 900, "currency": "PLN", "pricePln": 900,
                "beds": 2, "wifi": True, "airConditioning": True, "elevator": True,
                "checkInType": "Recepcja", "usługodawca": "Airbnb",
                "photos": [_p("1618773928121-c32242e63f39")],
            },
        ],
    },
    {
        "id": "demo-toskania-2023",
        "name": "Toskania 2023",
        "description": "Road trip przez serce Włoch — Florencja, Siena i Piza. Wino, pasta i zachodzące słońce nad cyprysami. Agriturismo wśród winnic i codzienne spacery po średniowiecznych uliczkach.",
        "startDate": "2023-07-08",
        "endDate": "2023-07-21",
        "countries": ["Włochy"],
        "tags": ["roadtrip", "włochy", "wino", "historia", "renesans"],
        "coverImage": _p("1534258936925-c58bed479fcb"),
        "odwiedzone_miasta": [
            {"miasto": "Rzym", "kraj": "Włochy", "daty": ["2023-07-08", "2023-07-09"]},
            {"miasto": "Florencja", "kraj": "Włochy", "daty": ["2023-07-09", "2023-07-14"]},
            {"miasto": "Siena", "kraj": "Włochy", "daty": ["2023-07-14", "2023-07-17"]},
            {"miasto": "Piza", "kraj": "Włochy", "daty": ["2023-07-17", "2023-07-20"]},
        ],
        "timeline": [
            {
                "date": "2023-07-09",
                "title": "Florencja — Uffizi i Ponte Vecchio",
                "description": "Galeria Uffizi z Botticellim i Leonardem da Vinci. Wieczorny spacer po Ponte Vecchio.",
                "photos": [_p("1534258936925-c58bed479fcb"), _p("1476174695857-11d8f66e2220")],
                "location": "Florencja, Włochy",
            },
            {
                "date": "2023-07-11",
                "title": "Kopuła Brunelleschiego",
                "description": "Wdrapanie na szczyt Duomo — 463 schody i niesamowita panorama Florencji.",
                "photos": [_p("1523906834658-6e24ef2386f9")],
                "location": "Florencja, Włochy",
            },
            {
                "date": "2023-07-14",
                "title": "Winnice pod Sieną",
                "description": "Degustacja Chianti Classico w winnicach Castello di Ama. Zachód słońca wśród cyprysów.",
                "photos": [_p("1568797629192-789acf8e8279"), _p("1523906834658-6e24ef2386f9")],
                "location": "Siena, Włochy",
            },
            {
                "date": "2023-07-17",
                "title": "Krzywa Wieża w Pizie",
                "description": "Klasyczne zdjęcie przy Krzywej Wieży. Campo dei Miracoli robi wrażenie nawet przy tłumach.",
                "photos": [_p("1571167685870-2d9adf5b3fbb")],
                "location": "Piza, Włochy",
            },
        ],
        "accommodation": [
            {
                "name": "Hotel Davanzati",
                "city": "Florencja", "country": "Włochy",
                "checkIn": "2023-07-09T14:00:00", "checkOut": "2023-07-14T11:00:00",
                "price": 1650, "currency": "PLN", "pricePln": 1650,
                "beds": 2, "wifi": True, "airConditioning": True,
                "checkInType": "Recepcja", "usługodawca": "Booking",
                "photos": [_p("1618773928121-c32242e63f39")],
            },
            {
                "name": "Agriturismo Podere San Lorenzo",
                "city": "Siena", "country": "Włochy",
                "checkIn": "2023-07-14T16:00:00", "checkOut": "2023-07-20T10:00:00",
                "price": 1440, "currency": "PLN", "pricePln": 1440,
                "beds": 2, "wifi": True, "airConditioning": True, "balcony": True,
                "checkInType": "Kod do drzwi", "usługodawca": "Airbnb",
                "photos": [_p("1568797629192-789acf8e8279")],
            },
        ],
    },
    {
        "id": "demo-nowy-jork-2023",
        "name": "Nowy Jork 2023",
        "description": "Tydzień w mieście, które nigdy nie śpi. Central Park złocił się jesienią, Brooklyn Bridge o świcie był magiczny, a pizza na Manhattanie naprawdę smakuje inaczej.",
        "startDate": "2023-10-05",
        "endDate": "2023-10-13",
        "countries": ["USA"],
        "tags": ["usa", "metropolia", "muzea", "jazz", "jesień"],
        "coverImage": _p("1496442226666-8d4d0e62e6e9"),
        "odwiedzone_miasta": [
            {"miasto": "Nowy Jork", "kraj": "USA", "daty": ["2023-10-05", "2023-10-13"]},
        ],
        "timeline": [
            {
                "date": "2023-10-06",
                "title": "Central Park i Upper East Side",
                "description": "Jesienny Central Park w pełnej krasie. Metropolitan Museum of Art — 3 godziny to za mało.",
                "photos": [_p("1534430480872-3498386e7856"), _p("1496442226666-8d4d0e62e6e9")],
                "location": "Nowy Jork, USA",
            },
            {
                "date": "2023-10-07",
                "title": "Brooklyn Bridge o świcie",
                "description": "Wstałem o 5:30 żeby przejść Brooklyn Bridge bez tłumów. Panorama Manhattanu z wody — bezcenna.",
                "photos": [_p("1549778399-f1c0b37dbda0"), _p("1558618666-fcd25c85cd64")],
                "location": "Brooklyn, Nowy Jork, USA",
            },
            {
                "date": "2023-10-08",
                "title": "Jazz w Village Vanguard",
                "description": "Wieczorny koncert jazzowy w legendarnym Village Vanguard. Potem kolacja w koreańskim BBQ.",
                "photos": [_p("1560930950-5cc20b80bd74")],
                "location": "Greenwich Village, Nowy Jork, USA",
            },
            {
                "date": "2023-10-09",
                "title": "MOMA i High Line",
                "description": "Museum of Modern Art z Warhola i Picassa. Park High Line — stara linia kolejowa przemieniona w ogród.",
                "photos": [_p("1534430480872-3498386e7856")],
                "location": "Nowy Jork, USA",
            },
        ],
        "accommodation": [
            {
                "name": "The Pod 51",
                "city": "Nowy Jork", "country": "USA",
                "checkIn": "2023-10-05T15:00:00", "checkOut": "2023-10-13T12:00:00",
                "price": 3200, "currency": "PLN", "pricePln": 3200,
                "beds": 2, "wifi": True, "airConditioning": True, "elevator": True,
                "floor": 5, "checkInType": "Recepcja", "usługodawca": "Booking",
                "photos": [_p("1631049307264-da0ec9d70304")],
            },
        ],
    },
    {
        "id": "demo-tajlandia-2022",
        "name": "Tajlandia 2022",
        "description": "Dwa tygodnie w Azji Południowo-Wschodniej — bazar Chatuchak, świątynie Chiang Mai i plaże Koh Samui. Tropikalne słońce, street food i niesamowita gościnność Tajów.",
        "startDate": "2022-01-15",
        "endDate": "2022-01-29",
        "countries": ["Tajlandia"],
        "tags": ["azja", "plaże", "street food", "świątynie", "egzotyka"],
        "coverImage": _p("1508009603885-50cf7c579365"),
        "odwiedzone_miasta": [
            {"miasto": "Bangkok", "kraj": "Tajlandia", "daty": ["2022-01-15", "2022-01-20"]},
            {"miasto": "Koh Samui", "kraj": "Tajlandia", "daty": ["2022-01-20", "2022-01-25"]},
            {"miasto": "Chiang Mai", "kraj": "Tajlandia", "daty": ["2022-01-25", "2022-01-28"]},
        ],
        "timeline": [
            {
                "date": "2022-01-16",
                "title": "Wat Pho i Grand Palace",
                "description": "Leżący Budda w Wat Pho — 46 metrów złoconego posągu. Grand Palace jak z bajki.",
                "photos": [_p("1508009603885-50cf7c579365"), _p("1552465011-b4e21bf6e79a")],
                "location": "Bangkok, Tajlandia",
            },
            {
                "date": "2022-01-17",
                "title": "Bazar Chatuchak",
                "description": "Jeden z największych tygodniowych targów na świecie — 15 000 stoisk. Wróciłem z torbą pełną rzeczy.",
                "photos": [_p("1519677100203-a0e668c92439")],
                "location": "Bangkok, Tajlandia",
            },
            {
                "date": "2022-01-21",
                "title": "Plaże Koh Samui",
                "description": "Chaweng Beach i Lamai Beach — turkusowa woda, coconut shake i relaks po intensywnym Bangkoku.",
                "photos": [_p("1552465011-b4e21bf6e79a")],
                "location": "Koh Samui, Tajlandia",
            },
            {
                "date": "2022-01-25",
                "title": "Słonie w Chiang Mai",
                "description": "Sanktuarium słoni Elephant Nature Park — możliwość karmienia i kąpieli ze słoniami w etyczny sposób.",
                "photos": [_p("1528360983277-13d401cdc186")],
                "location": "Chiang Mai, Tajlandia",
            },
            {
                "date": "2022-01-26",
                "title": "Doi Inthanon — dach Tajlandii",
                "description": "Najwyższy szczyt Tajlandii (2565 m npm), wodospady i mglisty las tropikalny.",
                "photos": [_p("1582672060674-bc2bd808a8b5")],
                "location": "Chiang Mai, Tajlandia",
            },
        ],
        "accommodation": [
            {
                "name": "Novotel Bangkok Silom Road",
                "city": "Bangkok", "country": "Tajlandia",
                "checkIn": "2022-01-15T14:00:00", "checkOut": "2022-01-20T12:00:00",
                "price": 900, "currency": "PLN", "pricePln": 900,
                "beds": 2, "wifi": True, "airConditioning": True, "elevator": True,
                "checkInType": "Recepcja", "usługodawca": "Booking",
                "photos": [_p("1618773928121-c32242e63f39")],
            },
            {
                "name": "Samui Palm Beach Resort",
                "city": "Koh Samui", "country": "Tajlandia",
                "checkIn": "2022-01-20T14:00:00", "checkOut": "2022-01-25T11:00:00",
                "price": 1350, "currency": "PLN", "pricePln": 1350,
                "beds": 2, "wifi": True, "airConditioning": True, "balcony": True,
                "checkInType": "Recepcja", "usługodawca": "Booking",
                "photos": [_p("1552465011-b4e21bf6e79a")],
            },
            {
                "name": "Nimman Mai Design Hotel",
                "city": "Chiang Mai", "country": "Tajlandia",
                "checkIn": "2022-01-25T15:00:00", "checkOut": "2022-01-28T12:00:00",
                "price": 420, "currency": "PLN", "pricePln": 420,
                "beds": 2, "wifi": True, "airConditioning": True,
                "checkInType": "Recepcja", "usługodawca": "Airbnb",
                "photos": [_p("1631049307264-da0ec9d70304")],
            },
        ],
    },
    {
        "id": "demo-czechy-austria-2023",
        "name": "Czechy i Austria 2023",
        "description": "Wielkanocny trip do sąsiadów — czeskie piwo i praski zamek, potem wiedeńskie Sachertorte, Albertina i spacer wzdłuż Ringu. Krótko, ale treściwie.",
        "startDate": "2023-04-07",
        "endDate": "2023-04-14",
        "countries": ["Czechy", "Austria"],
        "tags": ["europa", "kultura", "historia", "weekend", "piwo"],
        "coverImage": _p("1519677100203-a0e668c92439"),
        "odwiedzone_miasta": [
            {"miasto": "Praga", "kraj": "Czechy", "daty": ["2023-04-07", "2023-04-10"]},
            {"miasto": "Wiedeń", "kraj": "Austria", "daty": ["2023-04-10", "2023-04-14"]},
        ],
        "timeline": [
            {
                "date": "2023-04-08",
                "title": "Zamek Praski i Hradczany",
                "description": "Wzgórze Hradczany z dalekosiężnymi widokami. Katedra Św. Wita i Złota Uliczka.",
                "photos": [_p("1519677100203-a0e668c92439"), _p("1541849546-216549ae216d")],
                "location": "Praga, Czechy",
            },
            {
                "date": "2023-04-09",
                "title": "Stare Miasto i Most Karola",
                "description": "Most Karola o wschodzie słońca — bez tłumów, tylko mgła nad Wełtawą i muzycy.",
                "photos": [_p("1541849546-216549ae216d")],
                "location": "Praga, Czechy",
            },
            {
                "date": "2023-04-11",
                "title": "Wiedeń — Pałac Schönbrunn",
                "description": "Letnia rezydencja Habsburgów, 1441 pomieszczeń. Ogród w stylu barokowym z widokiem na miasto.",
                "photos": [_p("1516550135131-21a8d37c7017")],
                "location": "Wiedeń, Austria",
            },
            {
                "date": "2023-04-12",
                "title": "Albertina i Kunsthistorisches Museum",
                "description": "Rembrandt, Rubens i Monet w Albertinie. Wieczorem Sachertorte w oryginalnym Café Sacher.",
                "photos": [_p("1610543657811-feef44d8e7d0")],
                "location": "Wiedeń, Austria",
            },
        ],
        "accommodation": [
            {
                "name": "Hotel Maximilian Prague",
                "city": "Praga", "country": "Czechy",
                "checkIn": "2023-04-07T15:00:00", "checkOut": "2023-04-10T11:00:00",
                "price": 660, "currency": "PLN", "pricePln": 660,
                "beds": 2, "wifi": True, "airConditioning": True, "elevator": True,
                "checkInType": "Recepcja", "usługodawca": "Booking",
                "photos": [_p("1631049307264-da0ec9d70304")],
            },
            {
                "name": "Hotel Das Tyrol Vienna",
                "city": "Wiedeń", "country": "Austria",
                "checkIn": "2023-04-10T14:00:00", "checkOut": "2023-04-14T11:00:00",
                "price": 1120, "currency": "PLN", "pricePln": 1120,
                "beds": 2, "wifi": True, "airConditioning": True,
                "checkInType": "Recepcja", "usługodawca": "Booking",
                "photos": [_p("1618773928121-c32242e63f39")],
            },
        ],
    },
]

FLIGHTS = [
    {"id": "demo-flight-waw-nrt", "travelId": "demo-japonia-2024",
     "from": {"airport": "WAW", "city": "Warszawa", "coordinates": [52.1657, 20.9671]},
     "to": {"airport": "NRT", "city": "Tokio", "coordinates": [35.7720, 140.3929]},
     "airline": "LOT", "flightNumber": "LO085",
     "departureTime": "2024-03-20T12:30:00", "arrivalTime": "2024-03-21T08:15:00",
     "duration": 645, "distance": 8800, "price": "1890.00", "currency": "PLN", "pricePln": 1890},

    {"id": "demo-flight-kix-waw", "travelId": "demo-japonia-2024",
     "from": {"airport": "KIX", "city": "Osaka", "coordinates": [34.4269, 135.2440]},
     "to": {"airport": "WAW", "city": "Warszawa", "coordinates": [52.1657, 20.9671]},
     "airline": "LOT", "flightNumber": "LO086",
     "departureTime": "2024-04-04T10:00:00", "arrivalTime": "2024-04-04T17:45:00",
     "duration": 765, "distance": 8650, "price": "1890.00", "currency": "PLN", "pricePln": 1890},

    {"id": "demo-flight-waw-fco", "travelId": "demo-toskania-2023",
     "from": {"airport": "WAW", "city": "Warszawa", "coordinates": [52.1657, 20.9671]},
     "to": {"airport": "FCO", "city": "Rzym", "coordinates": [41.8003, 12.2389]},
     "airline": "Ryanair", "flightNumber": "FR4521",
     "departureTime": "2023-07-08T06:45:00", "arrivalTime": "2023-07-08T09:30:00",
     "duration": 165, "distance": 1740, "price": "280.00", "currency": "PLN", "pricePln": 280},

    {"id": "demo-flight-flr-waw", "travelId": "demo-toskania-2023",
     "from": {"airport": "FLR", "city": "Florencja", "coordinates": [43.8099, 11.2051]},
     "to": {"airport": "WAW", "city": "Warszawa", "coordinates": [52.1657, 20.9671]},
     "airline": "Ryanair", "flightNumber": "FR4522",
     "departureTime": "2023-07-21T07:15:00", "arrivalTime": "2023-07-21T10:30:00",
     "duration": 195, "distance": 1650, "price": "310.00", "currency": "PLN", "pricePln": 310},

    {"id": "demo-flight-waw-jfk", "travelId": "demo-nowy-jork-2023",
     "from": {"airport": "WAW", "city": "Warszawa", "coordinates": [52.1657, 20.9671]},
     "to": {"airport": "JFK", "city": "Nowy Jork", "coordinates": [40.6397, -73.7789]},
     "airline": "LOT", "flightNumber": "LO005",
     "departureTime": "2023-10-05T11:00:00", "arrivalTime": "2023-10-05T14:30:00",
     "duration": 570, "distance": 7200, "price": "2450.00", "currency": "PLN", "pricePln": 2450},

    {"id": "demo-flight-jfk-waw", "travelId": "demo-nowy-jork-2023",
     "from": {"airport": "JFK", "city": "Nowy Jork", "coordinates": [40.6397, -73.7789]},
     "to": {"airport": "WAW", "city": "Warszawa", "coordinates": [52.1657, 20.9671]},
     "airline": "LOT", "flightNumber": "LO006",
     "departureTime": "2023-10-13T18:00:00", "arrivalTime": "2023-10-14T10:00:00",
     "duration": 540, "distance": 7200, "price": "2450.00", "currency": "PLN", "pricePln": 2450},

    {"id": "demo-flight-waw-bkk", "travelId": "demo-tajlandia-2022",
     "from": {"airport": "WAW", "city": "Warszawa", "coordinates": [52.1657, 20.9671]},
     "to": {"airport": "BKK", "city": "Bangkok", "coordinates": [13.6811, 100.7474]},
     "airline": "Turkish Airlines", "flightNumber": "TK783",
     "departureTime": "2022-01-15T08:30:00", "arrivalTime": "2022-01-15T23:45:00",
     "duration": 795, "distance": 8700, "price": "1780.00", "currency": "PLN", "pricePln": 1780},

    {"id": "demo-flight-bkk-waw", "travelId": "demo-tajlandia-2022",
     "from": {"airport": "BKK", "city": "Bangkok", "coordinates": [13.6811, 100.7474]},
     "to": {"airport": "WAW", "city": "Warszawa", "coordinates": [52.1657, 20.9671]},
     "airline": "Turkish Airlines", "flightNumber": "TK784",
     "departureTime": "2022-01-29T01:30:00", "arrivalTime": "2022-01-29T08:45:00",
     "duration": 735, "distance": 8700, "price": "1780.00", "currency": "PLN", "pricePln": 1780},

    {"id": "demo-flight-bkk-usm", "travelId": "demo-tajlandia-2022",
     "from": {"airport": "BKK", "city": "Bangkok", "coordinates": [13.6811, 100.7474]},
     "to": {"airport": "USM", "city": "Koh Samui", "coordinates": [9.5130, 100.0136]},
     "airline": "Bangkok Airways", "flightNumber": "PG139",
     "departureTime": "2022-01-20T09:15:00", "arrivalTime": "2022-01-20T10:25:00",
     "duration": 70, "distance": 780, "price": "480.00", "currency": "PLN", "pricePln": 480},

    {"id": "demo-flight-usm-cnx", "travelId": "demo-tajlandia-2022",
     "from": {"airport": "USM", "city": "Koh Samui", "coordinates": [9.5130, 100.0136]},
     "to": {"airport": "CNX", "city": "Chiang Mai", "coordinates": [18.7676, 98.9626]},
     "airline": "Bangkok Airways", "flightNumber": "PG246",
     "departureTime": "2022-01-25T14:30:00", "arrivalTime": "2022-01-25T16:20:00",
     "duration": 110, "distance": 1050, "price": "520.00", "currency": "PLN", "pricePln": 520},
]

OTHER_TRANSPORTS = [
    {"id": "demo-train-tokyo-kyoto", "type": "train", "travelId": "demo-japonia-2024",
     "from": "Tokio", "to": "Kioto",
     "fromCoordinates": [35.6812, 139.7671], "toCoordinates": [35.0116, 135.7681],
     "departureTime": "2024-03-25T10:00:00", "duration": 135, "distance": 513,
     "price": "140.00", "currency": "USD", "pricePln": 558},

    {"id": "demo-train-kyoto-osaka", "type": "train", "travelId": "demo-japonia-2024",
     "from": "Kioto", "to": "Osaka",
     "fromCoordinates": [35.0116, 135.7681], "toCoordinates": [34.6937, 135.5023],
     "departureTime": "2024-03-30T10:30:00", "duration": 15, "distance": 75,
     "price": "18.00", "currency": "USD", "pricePln": 72},

    {"id": "demo-car-fco-florence", "type": "car", "travelId": "demo-toskania-2023",
     "from": "Rzym (FCO)", "to": "Florencja",
     "fromCoordinates": [41.8003, 12.2389], "toCoordinates": [43.7696, 11.2558],
     "departureTime": "2023-07-08T11:00:00", "duration": 180, "distance": 277,
     "price": "220.00", "currency": "PLN", "pricePln": 220},

    {"id": "demo-car-florence-siena", "type": "car", "travelId": "demo-toskania-2023",
     "from": "Florencja", "to": "Siena",
     "fromCoordinates": [43.7696, 11.2558], "toCoordinates": [43.3186, 11.3307],
     "departureTime": "2023-07-14T10:00:00", "duration": 75, "distance": 72,
     "price": "0", "currency": "PLN", "pricePln": 0},

    {"id": "demo-car-siena-pisa", "type": "car", "travelId": "demo-toskania-2023",
     "from": "Siena", "to": "Piza",
     "fromCoordinates": [43.3186, 11.3307], "toCoordinates": [43.7228, 10.4017],
     "departureTime": "2023-07-17T09:00:00", "duration": 90, "distance": 98,
     "price": "0", "currency": "PLN", "pricePln": 0},

    {"id": "demo-car-pisa-flr", "type": "car", "travelId": "demo-toskania-2023",
     "from": "Piza", "to": "Florencja (FLR)",
     "fromCoordinates": [43.7228, 10.4017], "toCoordinates": [43.8099, 11.2051],
     "departureTime": "2023-07-20T16:00:00", "duration": 60, "distance": 87,
     "price": "0", "currency": "PLN", "pricePln": 0},

    {"id": "demo-metro-jfk-manhattan", "type": "bus", "travelId": "demo-nowy-jork-2023",
     "from": "JFK Airport", "to": "Midtown Manhattan",
     "fromCoordinates": [40.6397, -73.7789], "toCoordinates": [40.7549, -73.9840],
     "departureTime": "2023-10-05T15:30:00", "duration": 75, "distance": 26,
     "price": "18.00", "currency": "USD", "pricePln": 76},

    {"id": "demo-tuktuk-bkk", "type": "tuk-tuk", "travelId": "demo-tajlandia-2022",
     "from": "Khao San Road", "to": "Wat Phra Kaew",
     "fromCoordinates": [13.7606, 100.4972], "toCoordinates": [13.7516, 100.4928],
     "departureTime": "2022-01-16T09:00:00", "duration": 15, "distance": 3,
     "price": "40.00", "currency": "THB", "pricePln": 5},

    {"id": "demo-ferry-samui", "type": "ferry", "travelId": "demo-tajlandia-2022",
     "from": "Koh Samui", "to": "Ko Pha-ngan",
     "fromCoordinates": [9.5130, 100.0136], "toCoordinates": [9.7333, 100.0667],
     "departureTime": "2022-01-22T10:00:00", "duration": 30, "distance": 25,
     "price": "15.00", "currency": "USD", "pricePln": 63},

    {"id": "demo-bus-waw-prague", "type": "bus", "travelId": "demo-czechy-austria-2023",
     "from": "Warszawa", "to": "Praga",
     "fromCoordinates": [52.2297, 21.0122], "toCoordinates": [50.0755, 14.4378],
     "departureTime": "2023-04-07T07:00:00", "duration": 480, "distance": 660,
     "price": "89.00", "currency": "PLN", "pricePln": 89},

    {"id": "demo-bus-prague-vienna", "type": "bus", "travelId": "demo-czechy-austria-2023",
     "from": "Praga", "to": "Wiedeń",
     "fromCoordinates": [50.0755, 14.4378], "toCoordinates": [48.2082, 16.3738],
     "departureTime": "2023-04-10T09:30:00", "duration": 255, "distance": 330,
     "price": "25.00", "currency": "EUR", "pricePln": 115},

    {"id": "demo-train-vienna-waw", "type": "train", "travelId": "demo-czechy-austria-2023",
     "from": "Wiedeń", "to": "Warszawa",
     "fromCoordinates": [48.2082, 16.3738], "toCoordinates": [52.2297, 21.0122],
     "departureTime": "2023-04-14T11:30:00", "duration": 480, "distance": 730,
     "price": "189.00", "currency": "PLN", "pricePln": 189},
]

SOUVENIRS = [
    # Japonia
    {"id": "demo-sv-jp-1", "travelId": "demo-japonia-2024", "name": "Wachlarz z jedwabiu — Kioto",
     "type": "rękodzieło", "price": 35, "currency": "USD", "pricePln": 140,
     "location": "Kioto", "country": "Japonia", "date": "2024-03-27",
     "imagePath": _p("1493976040374-85c8e12f0c0e", 400, 400)},

    {"id": "demo-sv-jp-2", "travelId": "demo-japonia-2024", "name": "Figurka Maneki-neko",
     "type": "figurka", "price": 20, "currency": "USD", "pricePln": 80,
     "location": "Tokio — Asakusa", "country": "Japonia", "date": "2024-03-22",
     "imagePath": _p("1590559899731-a382839e5549", 400, 400)},

    {"id": "demo-sv-jp-3", "travelId": "demo-japonia-2024", "name": "Herbata matcha ceremonial grade",
     "type": "jedzenie", "price": 28, "currency": "USD", "pricePln": 112,
     "location": "Kioto — Uji", "country": "Japonia", "date": "2024-03-28"},

    {"id": "demo-sv-jp-4", "travelId": "demo-japonia-2024", "name": "Kimono dziecięce",
     "type": "odzież", "price": 65, "currency": "USD", "pricePln": 260,
     "location": "Osaka — Dotonbori", "country": "Japonia", "date": "2024-04-01"},

    {"id": "demo-sv-jp-5", "travelId": "demo-japonia-2024", "name": "Sake Junmai Daiginjo",
     "type": "alkohol", "price": 45, "currency": "USD", "pricePln": 180,
     "location": "Tokio — Shinjuku", "country": "Japonia", "date": "2024-03-23"},

    # Toskania
    {"id": "demo-sv-it-1", "travelId": "demo-toskania-2023", "name": "Chianti Classico Riserva 2019",
     "type": "alkohol", "price": 28, "currency": "EUR", "pricePln": 130,
     "location": "Siena — Castello di Ama", "country": "Włochy", "date": "2023-07-15",
     "imagePath": _p("1523906834658-6e24ef2386f9", 400, 400)},

    {"id": "demo-sv-it-2", "travelId": "demo-toskania-2023", "name": "Ceramika z Florencji — zestaw",
     "type": "rękodzieło", "price": 45, "currency": "EUR", "pricePln": 208,
     "location": "Florencja — San Lorenzo", "country": "Włochy", "date": "2023-07-12"},

    {"id": "demo-sv-it-3", "travelId": "demo-toskania-2023", "name": "Truflowa oliwa z oliwek",
     "type": "jedzenie", "price": 22, "currency": "EUR", "pricePln": 102,
     "location": "Siena — rynek", "country": "Włochy", "date": "2023-07-15"},

    {"id": "demo-sv-it-4", "travelId": "demo-toskania-2023", "name": "Reprodukcja Botticellego — Narodziny Wenus",
     "type": "sztuka", "price": 55, "currency": "EUR", "pricePln": 254,
     "location": "Florencja — sklep Uffizi", "country": "Włochy", "date": "2023-07-10"},

    # Nowy Jork
    {"id": "demo-sv-ny-1", "travelId": "demo-nowy-jork-2023", "name": "Kubek MoMA z Warholem",
     "type": "kubek", "price": 24, "currency": "USD", "pricePln": 100,
     "location": "Nowy Jork — MoMA", "country": "USA", "date": "2023-10-09"},

    {"id": "demo-sv-ny-2", "travelId": "demo-nowy-jork-2023", "name": "NYPD cap — limitowana edycja",
     "type": "odzież", "price": 32, "currency": "USD", "pricePln": 133,
     "location": "Nowy Jork — Times Square", "country": "USA", "date": "2023-10-08"},

    {"id": "demo-sv-ny-3", "travelId": "demo-nowy-jork-2023", "name": "Magnesy z Brooklyn Bridge i Central Park",
     "type": "magnesy", "price": 12, "currency": "USD", "pricePln": 50,
     "location": "Nowy Jork", "country": "USA", "date": "2023-10-11"},

    # Tajlandia
    {"id": "demo-sv-th-1", "travelId": "demo-tajlandia-2022", "name": "Jedwabny szalik z tajską mandalą",
     "type": "odzież", "price": 800, "currency": "THB", "pricePln": 96,
     "location": "Bangkok — Jim Thompson", "country": "Tajlandia", "date": "2022-01-18",
     "imagePath": _p("1508009603885-50cf7c579365", 400, 400)},

    {"id": "demo-sv-th-2", "travelId": "demo-tajlandia-2022", "name": "Posążek Buddy z brązu",
     "type": "figurka", "price": 1200, "currency": "THB", "pricePln": 144,
     "location": "Chiang Mai — Waroros Market", "country": "Tajlandia", "date": "2022-01-26"},

    {"id": "demo-sv-th-3", "travelId": "demo-tajlandia-2022", "name": "Zestaw tajskich przypraw",
     "type": "jedzenie", "price": 350, "currency": "THB", "pricePln": 42,
     "location": "Chiang Mai", "country": "Tajlandia", "date": "2022-01-26"},

    {"id": "demo-sv-th-4", "travelId": "demo-tajlandia-2022", "name": "Słoń rzeźbiony w drewnie tekowym",
     "type": "figurka", "price": 600, "currency": "THB", "pricePln": 72,
     "location": "Chiang Mai", "country": "Tajlandia", "date": "2022-01-27"},

    {"id": "demo-sv-th-5", "travelId": "demo-tajlandia-2022", "name": "Tajska herbata mleczna — zestaw",
     "type": "jedzenie", "price": 280, "currency": "THB", "pricePln": 34,
     "location": "Koh Samui", "country": "Tajlandia", "date": "2022-01-23"},

    # Czechy/Austria
    {"id": "demo-sv-cz-1", "travelId": "demo-czechy-austria-2023", "name": "Kryształy boheskie — kieliszki do wina",
     "type": "rękodzieło", "price": 850, "currency": "CZK", "pricePln": 165,
     "location": "Praga — Moser Crystal", "country": "Czechy", "date": "2023-04-09"},

    {"id": "demo-sv-at-1", "travelId": "demo-czechy-austria-2023", "name": "Sachertorte w oryginalnym opakowaniu",
     "type": "jedzenie", "price": 38, "currency": "EUR", "pricePln": 175,
     "location": "Wiedeń — Hotel Sacher", "country": "Austria", "date": "2023-04-12"},

    {"id": "demo-sv-at-2", "travelId": "demo-czechy-austria-2023", "name": "Mozart Kugeln — czekoladki",
     "type": "jedzenie", "price": 15, "currency": "EUR", "pricePln": 69,
     "location": "Wiedeń — Altstadt", "country": "Austria", "date": "2023-04-13"},
]


def seed_demo() -> None:
    demo = get_demo_user()
    if demo is None:
        demo = create_demo_user()

    uid = demo.id

    with db() as conn:
        row = conn.execute(
            "SELECT data FROM travels WHERE id='demo-seed-version' AND user_id=?", (uid,)
        ).fetchone()
        if row:
            try:
                if json.loads(row["data"]).get("v") == SEED_VERSION:
                    return
            except Exception:
                pass

        conn.execute("DELETE FROM travels WHERE user_id=?", (uid,))
        conn.execute("DELETE FROM flights WHERE user_id=?", (uid,))
        conn.execute("DELETE FROM car_trips WHERE user_id=?", (uid,))
        conn.execute("DELETE FROM other_transports WHERE user_id=?", (uid,))
        conn.execute("DELETE FROM souvenirs WHERE user_id=?", (uid,))

        conn.execute(
            "INSERT INTO travels (id, user_id, data) VALUES (?,?,?)",
            ("demo-seed-version", uid, json.dumps({"v": SEED_VERSION}))
        )

        for t in TRAVELS:
            conn.execute(
                "INSERT INTO travels (id, user_id, data) VALUES (?,?,?)",
                (t["id"], uid, json.dumps(t, ensure_ascii=False))
            )

        for f in FLIGHTS:
            conn.execute(
                "INSERT INTO flights (id, user_id, travel_id, data) VALUES (?,?,?,?)",
                (f["id"], uid, f["travelId"], json.dumps(f, ensure_ascii=False))
            )

        for tr in OTHER_TRANSPORTS:
            if tr.get("type") == "car":
                conn.execute(
                    "INSERT INTO car_trips (id, user_id, travel_id, data) VALUES (?,?,?,?)",
                    (tr["id"], uid, tr["travelId"], json.dumps(tr, ensure_ascii=False))
                )
            else:
                conn.execute(
                    "INSERT INTO other_transports (id, user_id, travel_id, data) VALUES (?,?,?,?)",
                    (tr["id"], uid, tr["travelId"], json.dumps(tr, ensure_ascii=False))
                )

        for sv in SOUVENIRS:
            conn.execute(
                "INSERT INTO souvenirs (id, user_id, travel_id, data) VALUES (?,?,?,?)",
                (sv["id"], uid, sv["travelId"], json.dumps(sv, ensure_ascii=False))
            )
