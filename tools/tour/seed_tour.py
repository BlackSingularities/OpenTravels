"""Seed an empty local OpenTravels with the invented trips of the tour.

Run from backend/ against a fresh instance started with its own DATA_PATH:

    DATA_PATH=/tmp/tourdata FRONTEND_DIR=../frontend/dist uvicorn app.main:app --port 8124
    DATA_PATH=/tmp/tourdata python ../tools/tour/seed_tour.py http://127.0.0.1:8124 ../frontend/public/tour ids.json
    python ../tools/tour/record_tour.py http://127.0.0.1:8124 ids.json ../frontend/src/features/tour/fixtures

One user per language (ola, ola.en); the recorder replaces ids, media paths and the user name.
"""
import datetime as dt
import json
import math
import sys
import urllib.request
import uuid

BASE, PICS = sys.argv[1].rstrip("/"), sys.argv[2]
sys.path.insert(0, ".")
TODAY = dt.date.today()


def D(n):
    return (TODAY + dt.timedelta(days=n)).isoformat()


def call(method, path, body=None, token=None, lang="pl", form=None):
    headers = {"Accept-Language": lang}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = None
    if form is not None:
        boundary = uuid.uuid4().hex
        parts = []
        for k, v in form.items():
            if isinstance(v, tuple):
                name, blob = v
                parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"; filename="{name}"\r\nContent-Type: image/jpeg\r\n\r\n'.encode() + blob + b"\r\n")
            else:
                parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
        data = b"".join(parts) + f"--{boundary}--\r\n".encode()
        headers["Content-Type"] = f"multipart/form-data; boundary={boundary}"
    elif body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(BASE + path, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            raw = r.read()
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        raise SystemExit(f"{method} {path} -> {e.code} {e.read()[:400]!r}")


T = {
    "pl": dict(
        lis="Lizbona i Porto", lis_d="Tydzień w Portugalii: Alfama, Belém, pociąg na północ i Porto nad Douro.",
        sic="Sycylia samochodem", sic_d="Wschodnie wybrzeże i Palermo: Etna, Taormina, Syrakuzy, barokowe Noto.",
        vie="Wiedeń na weekend", vie_d="Muzea, kawiarnie i Prater.",
        alfama="Apartament w Alfamie", porto_h="Hotel nad Douro", taor="Pensjonat z widokiem na morze", orti="Mieszkanie na Ortigii", pal="Hotel przy katedrze", vien="Hotel przy Naschmarkt",
        etna="Wycieczka na Etnę", teatro="Teatr grecki w Taorminie", neap="Park archeologiczny Neapolis", noto="Katedra w Noto", capp="Katakumby kapucynów",
        cann="Cannoli w Pasticceria", cer="Ceramika z Caltagirone", wine="Wino Nero d'Avola", gel="Granita i brioche", fuel="Tankowanie", tram="Tramwaj 28", fado="Kolacja z fado", lello="Księgarnia Lello", port="Degustacja porto",
        rent="Wynajem auta", note1="Kupić bilety do Neapolis przed 9, potem kolejka.", note2="Na Ortigii parking tylko poza wyspą.",
        mail_t="Potwierdzenie rezerwacji: pociąg Lizbona - Porto", mail_s="AI odczytało bilet Alfa Pendular i zmianę godziny zameldowania.",
        ch1="Pociąg Alfa Pendular do Porto", ch2="Późniejsze zameldowanie w hotelu", ch3="Kolacja z fado w Alfamie",
        r1="Bilet z maila od CP, miejsce 42 w wagonie 3.", r2="Hotel napisał, że pokój będzie gotowy od 16:00.", r3="Rezerwacja stolika z tego samego maila.",
        ov_t="Lizbona i Porto w sześć dni", ov_l="Trzy noce w Alfamie, szybki pociąg na północ i dwie noce nad Douro. Plan zostawia popołudnia luźne, bo w Lizbonie najlepiej chodzi się bez pośpiechu.",
        hl=["Tramwaj 28 rano, zanim przyjdą tłumy", "Belém i pastéis de nata", "Zachód słońca z Miradouro da Senhora do Monte", "Most Ludwika I i piwnice porto"],
        days=[
            ("Przylot i Alfama", "Lizbona", [("flight", "Lot do Lizbony", "09:40", None), ("stay", "Zameldowanie w Alfamie", "15:00", None), ("sight", "Miradouro da Senhora do Monte", "19:30", "walk")]),
            ("Belém", "Lizbona", [("transport", "Tramwaj 15 do Belém", "09:30", "tram"), ("sight", "Klasztor Hieronimitów", "10:15", "walk"), ("activity", "Pastéis de Belém", "12:30", None), ("sight", "Wieża Belém", "14:00", "walk")]),
            ("Tramwaj 28 i fado", "Lizbona", [("transport", "Tramwaj 28 przez Graçę", "08:30", "tram"), ("sight", "Zamek św. Jerzego", "10:00", "walk"), ("activity", "Kolacja z fado", "20:30", None)]),
            ("Pociąg na północ", "Porto", [("transport", "Alfa Pendular do Porto", "09:39", "train"), ("stay", "Hotel nad Douro", "16:00", None), ("sight", "Ribeira o zmierzchu", "19:00", "walk")]),
            ("Porto", "Porto", [("sight", "Księgarnia Lello", "09:30", "walk"), ("sight", "Most Ludwika I", "12:00", "walk"), ("activity", "Degustacja porto w Gaia", "16:00", None)]),
            ("Powrót", "Porto", [("transport", "Metro na lotnisko", "11:00", "metro"), ("flight", "Lot do Warszawy", "14:05", None)]),
        ],
        bk=["Bilety na tramwaj 28 (karta Viva Viagem)", "Wejście do Lello z godziną", "Stolik na fado"],
        tips=[("tip", "Karta Viva Viagem działa w metrze, tramwajach i promach, warto doładować ją na lotnisku."), ("warn", "W Alfamie strome bruki: wygodne buty zamiast sandałów.")],
        sum_h="Sycylia od Etny po Palermo", sum_l="Osiem dni samochodem po wschodniej Sycylii i stolicy: 640 km, cztery noclegi, trzy miasta.",
        sum_n="Podróż zaczęła się w Katanii, skąd samochodem pojechaliśmy pod Etnę i do Taorminy. Potem dwie noce na Ortigii, wypad do Noto i na koniec Palermo z wycieczką do Cefalù.",
        rec="Dzień w Syrakuzach i Noto", voice="Parking pod katedrą był pełny, stanęliśmy przy dworcu.",
        party="Ola",
    ),
    "en": dict(
        lis="Lisbon and Porto", lis_d="A week in Portugal: Alfama, Belém, the train north and Porto on the Douro.",
        sic="Sicily by car", sic_d="The east coast and Palermo: Etna, Taormina, Syracuse, baroque Noto.",
        vie="A weekend in Vienna", vie_d="Museums, coffee houses and the Prater.",
        alfama="Apartment in Alfama", porto_h="Hotel on the Douro", taor="Guesthouse with a sea view", orti="Flat on Ortigia", pal="Hotel by the cathedral", vien="Hotel by the Naschmarkt",
        etna="Trip to Mount Etna", teatro="Greek theatre in Taormina", neap="Neapolis archaeological park", noto="Noto cathedral", capp="Capuchin catacombs",
        cann="Cannoli at a pasticceria", cer="Caltagirone ceramics", wine="Nero d'Avola wine", gel="Granita and brioche", fuel="Fuel", tram="Tram 28", fado="Dinner with fado", lello="Lello bookshop", port="Port tasting",
        rent="Car rental", note1="Buy Neapolis tickets before 9, the queue comes later.", note2="On Ortigia park outside the island.",
        mail_t="Booking confirmation: train Lisbon - Porto", mail_s="The AI read the Alfa Pendular ticket and a new check-in time.",
        ch1="Alfa Pendular train to Porto", ch2="Later hotel check-in", ch3="Dinner with fado in Alfama",
        r1="Ticket from the CP email, seat 42 in coach 3.", r2="The hotel wrote that the room is ready from 16:00.", r3="Table booking from the same email.",
        ov_t="Lisbon and Porto in six days", ov_l="Three nights in Alfama, a fast train north and two nights on the Douro. Afternoons stay loose, Lisbon is best on foot and without a rush.",
        hl=["Tram 28 early, before the crowds", "Belém and pastéis de nata", "Sunset from Miradouro da Senhora do Monte", "Luís I Bridge and the port cellars"],
        days=[
            ("Arrival and Alfama", "Lisbon", [("flight", "Flight to Lisbon", "09:40", None), ("stay", "Check-in in Alfama", "15:00", None), ("sight", "Miradouro da Senhora do Monte", "19:30", "walk")]),
            ("Belém", "Lisbon", [("transport", "Tram 15 to Belém", "09:30", "tram"), ("sight", "Jerónimos Monastery", "10:15", "walk"), ("activity", "Pastéis de Belém", "12:30", None), ("sight", "Belém Tower", "14:00", "walk")]),
            ("Tram 28 and fado", "Lisbon", [("transport", "Tram 28 through Graça", "08:30", "tram"), ("sight", "São Jorge Castle", "10:00", "walk"), ("activity", "Dinner with fado", "20:30", None)]),
            ("Train north", "Porto", [("transport", "Alfa Pendular to Porto", "09:39", "train"), ("stay", "Hotel on the Douro", "16:00", None), ("sight", "Ribeira at dusk", "19:00", "walk")]),
            ("Porto", "Porto", [("sight", "Lello bookshop", "09:30", "walk"), ("sight", "Luís I Bridge", "12:00", "walk"), ("activity", "Port tasting in Gaia", "16:00", None)]),
            ("Going home", "Porto", [("transport", "Metro to the airport", "11:00", "metro"), ("flight", "Flight to Warsaw", "14:05", None)]),
        ],
        bk=["Tram 28 tickets (Viva Viagem card)", "Timed entry to Lello", "Table for fado"],
        tips=[("tip", "The Viva Viagem card works on the metro, trams and ferries, top it up at the airport."), ("warn", "Alfama has steep cobbles: proper shoes, not sandals.")],
        sum_h="Sicily from Etna to Palermo", sum_l="Eight days by car on eastern Sicily and the capital: 640 km, four stays, three cities.",
        sum_n="The trip started in Catania, from where we drove up Etna and to Taormina. Then two nights on Ortigia, a day in Noto and finally Palermo with a trip to Cefalù.",
        rec="A day in Syracuse and Noto", voice="The car park by the cathedral was full, we parked at the station.",
        party="Ola",
    ),
}

GEO = {
    "Lizbona": [38.7139, -9.1334], "Porto": [41.1408, -8.6112], "LIS": [38.7742, -9.1342], "OPO": [41.2481, -8.6814], "WAW": [52.1657, 20.9671],
    "CTA": [37.4668, 15.0664], "PMO": [38.1824, 13.0999], "Taormina": [37.8526, 15.2877], "Siracusa": [37.0606, 15.2933], "Palermo": [38.1157, 13.3615],
    "Etna": [37.7510, 14.9934], "Noto": [36.8920, 15.0690], "Cefalu": [38.0386, 14.0228], "Wien": [48.2003, 16.3625],
}


def seed(lang, token):
    L = T[lang]
    city = (lambda pl, en: pl if lang == "pl" else en)
    # ── Lisbon and Porto (upcoming) ─────────────────────────────────────────
    lis = call("POST", "/api/editor/travels", {"name": L["lis"], "description": L["lis_d"], "startDate": D(14), "endDate": D(19),
                                               "countries": ["Portugal"], "participants": [L["party"], "Tomek"], "tags": ["city"]}, token, lang)["id"]
    call("POST", f"/api/editor/travels/{lis}/flights", {"from": {"city": city("Warszawa", "Warsaw"), "airport": "WAW", "country": "Poland", "coordinates": GEO["WAW"]},
         "to": {"city": city("Lizbona", "Lisbon"), "airport": "LIS", "country": "Portugal", "coordinates": GEO["LIS"]},
         "departureTime": D(14) + "T06:15", "arrivalTime": D(14) + "T09:40", "flightNumber": "TP1245", "airline": "TAP Air Portugal", "aircraft": "Airbus A320neo",
         "seatNumber": "14A", "price": 1180, "currency": "PLN", "bookingRef": "TP7QXK", "checkInOpens": D(13) + "T06:15"}, token, lang)
    call("POST", f"/api/editor/travels/{lis}/flights", {"from": {"city": "Porto", "airport": "OPO", "country": "Portugal", "coordinates": GEO["OPO"]},
         "to": {"city": city("Warszawa", "Warsaw"), "airport": "WAW", "country": "Poland", "coordinates": GEO["WAW"]},
         "departureTime": D(19) + "T14:05", "arrivalTime": D(19) + "T19:30", "flightNumber": "LO420", "airline": "LOT Polish Airlines", "aircraft": "Boeing 737 MAX 8",
         "price": 960, "currency": "PLN", "bookingRef": "LO8P2M", "checkInOpens": D(18) + "T14:05"}, token, lang)
    call("POST", f"/api/editor/travels/{lis}/accommodations", {"name": L["alfama"], "city": city("Lizbona", "Lisbon"), "address": "Rua dos Remédios 54, Lisboa", "coordinates": [38.7118, -9.1288],
         "checkIn": D(14) + "T15:00", "checkOut": D(17) + "T11:00", "price": 540, "currency": "EUR", "provider": "Booking.com", "bookingRef": "4471-2290",
         "paymentDue": D(7), "amountDue": 540, "freeCancelUntil": D(5) + "T23:59", "wifi": True, "kitchen": True}, token, lang)
    call("POST", f"/api/editor/travels/{lis}/accommodations", {"name": L["porto_h"], "city": "Porto", "address": "Cais da Ribeira 12, Porto", "coordinates": [41.1405, -8.6131],
         "checkIn": D(17) + "T15:00", "checkOut": D(19) + "T11:00", "price": 310, "currency": "EUR", "provider": "Hotel", "bookingRef": "RIB-1182", "airConditioning": True, "elevator": True}, token, lang)
    call("POST", f"/api/editor/travels/{lis}/expenses", {"kind": "activity", "name": L["fado"], "date": D(16), "time": "20:30", "category": "Jedzenie",
         "location": "Alfama", "coordinates": [38.7112, -9.1300], "price": 90, "currency": "EUR"}, token, lang)
    days = []
    for i, (title, base, items) in enumerate(L["days"]):
        out = []
        for j, (kind, name, time, mode) in enumerate(items):
            it = {"id": f"it{i}{j}", "kind": kind, "title": name, "time": time}
            if mode:
                it["mode"] = mode
            out.append(it)
        days.append({"date": D(14 + i), "title": title, "base": base, "items": out})
    view = {"version": 1, "party": [{"name": L["party"], "age": 34}, {"name": "Tomek", "age": 36}],
            "modules": {"overview": {"title": L["ov_t"], "lede": L["ov_l"], "highlights": L["hl"]}, "days": days,
                        "bookings": {"items": [{"id": f"bk{k}", "title": t, "status": "todo"} for k, t in enumerate(L["bk"])]},
                        "tips": {"items": [{"tone": a, "text": b} for a, b in L["tips"]]}}}
    call("PUT", f"/api/editor/travels/{lis}/plan-view", view, token, lang)

    # ── Sicily by car (past) ────────────────────────────────────────────────
    s0 = -62
    sic = call("POST", "/api/editor/travels", {"name": L["sic"], "description": L["sic_d"], "startDate": D(s0), "endDate": D(s0 + 7),
                                               "countries": ["Italy"], "participants": [L["party"], "Tomek"], "tags": ["roadtrip"]}, token, lang)["id"]
    call("POST", f"/api/editor/travels/{sic}/flights", {"from": {"city": city("Kraków", "Krakow"), "airport": "KRK", "country": "Poland", "coordinates": [50.0777, 19.7848]},
         "to": {"city": city("Katania", "Catania"), "airport": "CTA", "country": "Italy", "coordinates": GEO["CTA"]},
         "departureTime": D(s0) + "T07:10", "arrivalTime": D(s0) + "T09:55", "flightNumber": "FR2321", "airline": "Ryanair", "aircraft": "Boeing 737-800", "price": 640, "currency": "PLN"}, token, lang)
    call("POST", f"/api/editor/travels/{sic}/flights", {"from": {"city": "Palermo", "airport": "PMO", "country": "Italy", "coordinates": GEO["PMO"]},
         "to": {"city": city("Kraków", "Krakow"), "airport": "KRK", "country": "Poland", "coordinates": [50.0777, 19.7848]},
         "departureTime": D(s0 + 7) + "T18:20", "arrivalTime": D(s0 + 7) + "T21:05", "flightNumber": "FR2322", "airline": "Ryanair", "aircraft": "Boeing 737-800", "price": 590, "currency": "PLN"}, token, lang)
    legs = [("Catania", GEO["CTA"], "Taormina", GEO["Taormina"], 0, 62), ("Taormina", GEO["Taormina"], "Siracusa", GEO["Siracusa"], 2, 118),
            ("Siracusa", GEO["Siracusa"], "Noto", GEO["Noto"], 3, 38), ("Siracusa", GEO["Siracusa"], "Palermo", GEO["Palermo"], 5, 258), ("Palermo", GEO["Palermo"], "Cefalù", GEO["Cefalu"], 6, 70)]
    for a, ac, b, bc, day, km in legs:
        call("POST", f"/api/editor/travels/{sic}/car-trips", {"from": a, "fromCoordinates": ac, "to": b, "toCoordinates": bc, "date": D(s0 + day), "departureTime": "10:00",
             "arrivalTime": "12:00", "vehicle": "Fiat 500", "distance": km, "fuelCost": round(km * 0.11, 2), "fuelCurrency": "EUR"}, token, lang)
    for name, c, co, a, b, price in [(L["taor"], "Taormina", [37.8512, 15.2884], 0, 2, 280), (L["orti"], "Siracusa", [37.0602, 15.2948], 2, 5, 330), (L["pal"], "Palermo", [38.1145, 13.3565], 5, 7, 260)]:
        call("POST", f"/api/editor/travels/{sic}/accommodations", {"name": name, "city": c, "coordinates": co, "checkIn": D(s0 + a) + "T15:00", "checkOut": D(s0 + b) + "T10:30",
             "price": price, "currency": "EUR", "provider": "Booking.com"}, token, lang)
    acts = [(L["etna"], 1, "09:00", "Wycieczki", GEO["Etna"], 75), (L["teatro"], 1, "17:00", "Zwiedzanie", [37.8524, 15.2921], 28), (L["neap"], 3, "09:00", "Zwiedzanie", [37.0754, 15.2768], 26),
            (L["noto"], 3, "15:00", "Zwiedzanie", GEO["Noto"], 6), (L["capp"], 6, "11:00", "Zwiedzanie", [38.1117, 13.3402], 10)]
    for name, day, time, cat, co, price in acts:
        call("POST", f"/api/editor/travels/{sic}/expenses", {"kind": "activity", "name": name, "date": D(s0 + day), "time": time, "category": cat, "location": name,
             "coordinates": co, "price": price, "currency": "EUR", "notes": L["note1"] if day == 3 and time == "09:00" else ""}, token, lang)
    buys = [(L["cann"], 1, "Jedzenie", 9), (L["cer"], 4, "Pamiątki", 45), (L["wine"], 5, "Jedzenie", 18), (L["gel"], 3, "Jedzenie", 7), (L["fuel"], 5, "Paliwo", 62)]
    for name, day, cat, price in buys:
        call("POST", f"/api/editor/travels/{sic}/expenses", {"kind": "purchase", "name": name, "date": D(s0 + day), "time": "13:00", "category": cat, "price": price, "currency": "EUR"}, token, lang)
    pics = [("etna", 1, GEO["Etna"]), ("taormina", 1, [37.8510, 15.2930]), ("teatro", 1, [37.8524, 15.2921]), ("siracusa", 2, [37.0640, 15.2900]), ("ortigia", 3, [37.0590, 15.2950]),
            ("noto", 3, GEO["Noto"]), ("palermo", 5, [38.1150, 13.3610]), ("mondello", 6, [38.2050, 13.3260]), ("cefalu", 6, GEO["Cefalu"])]
    for k, (name, day, co) in enumerate(pics):
        with open(f"{PICS}/{name}.jpg", "rb") as fh:
            blob = fh.read()
        call("POST", "/api/editor/photos/upload", token=token, lang=lang, form={"file": (f"IMG_{4100 + k}.jpg", blob), "travel_id": sic,
             "metadata": json.dumps({"date": D(s0 + day), "time": f"{10 + k % 8:02d}:{(k * 13) % 60:02d}", "coordinates": co, "camera": "Fujifilm X100V",
                                     "location": name.capitalize(), "description": ""})})
    summary = {"headline": L["sum_h"], "lead": L["sum_l"], "narrative": L["sum_n"],
               "route": [{"order": 1, "city": "Taormina", "country": "Italy", "nights": 2}, {"order": 2, "city": "Siracusa", "country": "Italy", "nights": 3}, {"order": 3, "city": "Palermo", "country": "Italy", "nights": 2}]}
    call("PUT", f"/api/editor/travels/{sic}/summary", summary, token, lang)
    # recorder: one day around Syracuse and Noto, a fix every 30 s
    rec = call("POST", "/api/recorder/recordings", {"name": L["rec"], "travelId": sic}, token, lang)
    rec_id = rec.get("id") or rec.get("recording", {}).get("id")
    start = dt.datetime.fromisoformat(D(s0 + 3) + "T08:30:00+01:00")
    path = [(37.0602, 15.2948, 0), (37.0754, 15.2768, 25), (37.0754, 15.2768, 150), (37.0602, 15.2948, 175), (36.8920, 15.0690, 225), (36.8920, 15.0690, 360), (37.0602, 15.2948, 410)]
    pts, t = [], 0
    for (a1, o1, m1), (a2, o2, m2) in zip(path, path[1:]):
        steps = max(1, (m2 - m1) * 2)
        for s in range(steps):
            f = s / steps
            jitter = math.sin((t + s) * 0.7) * 0.0004
            pts.append({"t": (start + dt.timedelta(minutes=m1, seconds=30 * s)).timestamp(), "lat": a1 + (a2 - a1) * f + jitter, "lon": o1 + (o2 - o1) * f - jitter, "acc": 8})
        t += steps
    for i in range(0, len(pts), 500):
        call("POST", f"/api/recorder/recordings/{rec_id}/points", {"points": pts[i:i + 500]}, token, lang)
    call("POST", f"/api/recorder/recordings/{rec_id}/notes", {"text": L["voice"], "t": (start + dt.timedelta(minutes=230)).timestamp(), "lat": 36.893, "lon": 15.068, "kind": "voice"}, token, lang)
    try:
        call("POST", f"/api/recorder/recordings/{rec_id}/analyze", {}, token, lang)
    except SystemExit as e:
        print("analyze skipped:", e)

    # ── Vienna (older, for the statistics) ──────────────────────────────────
    vie = call("POST", "/api/editor/travels", {"name": L["vie"], "description": L["vie_d"], "startDate": D(-190), "endDate": D(-187), "countries": ["Austria"]}, token, lang)["id"]
    call("POST", f"/api/editor/travels/{vie}/other-transports", {"type": "pociąg", "operator": "ÖBB Railjet", "from": city("Warszawa", "Warsaw"), "fromCoordinates": [52.2289, 21.0032],
         "to": city("Wiedeń", "Vienna"), "toCoordinates": [48.1851, 16.3762], "departureTime": D(-190) + "T07:05", "arrivalTime": D(-190) + "T14:58", "price": 39, "currency": "EUR"}, token, lang)
    call("POST", f"/api/editor/travels/{vie}/other-transports", {"type": "pociąg", "operator": "ÖBB Railjet", "from": city("Wiedeń", "Vienna"), "fromCoordinates": [48.1851, 16.3762],
         "to": city("Warszawa", "Warsaw"), "toCoordinates": [52.2289, 21.0032], "departureTime": D(-187) + "T09:10", "arrivalTime": D(-187) + "T17:02", "price": 45, "currency": "EUR"}, token, lang)
    call("POST", f"/api/editor/travels/{vie}/accommodations", {"name": L["vien"], "city": city("Wiedeń", "Vienna"), "coordinates": [48.1985, 16.3640], "checkIn": D(-190) + "T15:00",
         "checkOut": D(-187) + "T10:00", "price": 360, "currency": "EUR"}, token, lang)
    return {"lis": lis, "sic": sic, "vie": vie, "rec": rec_id}


def pool(lang, user_id, lis):
    """The mail scene's result: proposals from one booking e-mail, stored the way the mailbox does."""
    from app.database import db
    from app.services import pool_service
    L = T[lang]
    with db() as c:
        tr = json.loads(c.execute("select data from travels where id=?", (lis,)).fetchone()[0])
    acc = [a for a in tr["accommodation"] if a["city"] == "Porto"][0]
    draft = {"travelId": lis, "summary": L["mail_s"], "changes": [
        {"section": "otherTransport", "action": "create", "title": L["ch1"], "reason": L["r1"], "data": {
            "type": "pociąg", "operator": "CP Alfa Pendular", "from": "Lisboa Santa Apolónia", "fromCoordinates": [38.7135, -9.1225], "to": "Porto Campanhã",
            "toCoordinates": [41.1486, -8.5856], "departureTime": D(17) + "T09:39", "arrivalTime": D(17) + "T12:28", "price": 32.4, "currency": "EUR", "bookingRef": "CP-88213", "notes": "Wagon 3, 42"}},
        {"section": "timeline", "action": "create", "title": L["ch3"], "reason": L["r3"], "data": {"kind": "activity", "name": L["fado"] + " (Clube de Fado)", "date": D(16), "time": "21:00", "category": "Jedzenie", "location": "Alfama", "price": 90, "currency": "EUR"}},
        {"section": "accommodation", "action": "update", "targetId": acc["id"], "title": L["ch2"], "reason": L["r2"], "before": acc, "data": {"checkIn": acc["checkIn"][:10] + "T16:00"}},
    ]}
    return pool_service.store(user_id, draft, kind="mail", title=L["mail_t"], sender="bilhetes@cp.pt")


def enable_everything():
    """The tour shows every module, also those an installation switched off."""
    from app import modules
    from app.services.user_service import save_ai_settings, save_smtp_settings
    save_ai_settings({"ai_openrouter_api_key": "sk-demo-not-real", "ai_openrouter_model": "demo/model"})
    save_smtp_settings({"smtp_host": "smtp.example.com", "smtp_user": "demo"})
    modules.set_enabled({m.id: True for m in modules.MODULES})


if __name__ == "__main__":
    from app.auth.service import create_access_token
    from app.services.user_service import create_user
    tok = call("POST", "/api/setup", {"username": "ola", "email": "ola@example.com", "password": "demo-demo-demo-1", "mode": "household", "access": "lan",
                                      "baseUrl": BASE, "language": "pl", "timezone": "Europe/Warsaw", "currency": "PLN"})["access_token"]
    call("POST", "/api/setup/complete", {}, tok)
    en = create_user(username="ola.en", email="ola.en@example.com", password="demo-demo-demo-1", is_admin=True, is_active=True, is_approved=True)
    ids = {"pl": {"token": tok, "user": call("GET", "/api/auth/me", token=tok)["id"]}, "en": {"token": create_access_token(en), "user": en.id}}
    for lang in ("pl", "en"):
        ids[lang].update(seed(lang, ids[lang]["token"]))
        print(lang, pool(lang, ids[lang]["user"], ids[lang]["lis"]))
    enable_everything()
    json.dump(ids, open(sys.argv[3], "w"), indent=1)
    print("Restart the server so the switched-on modules take effect, then record.")
