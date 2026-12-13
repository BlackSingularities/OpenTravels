import json
import math
import mimetypes
import shutil
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Optional
from urllib import parse, request
from zoneinfo import ZoneInfo

from starlette.concurrency import run_in_threadpool

from ..config import USER_AGENT, settings
from ..database import db
from . import ai_app_sections
from . import app_schema
from . import editor_service
from . import travel_summary_service
from .canonical import visited_cities
from .data_service import get_airports, get_data_service
from .openrouter_client import (
    OPENROUTER_API,
    chat_completion as _chat_completion,
    extract_json as _extract_json,
    get_openrouter_config,
    json_request as _json_request,
    list_openrouter_models,
    setting_float as _setting_float,
)
from .user_service import get_ai_settings
from ..i18n import t


MAX_AI_FILE_BYTES = 100 * 1024 * 1024
AI_IMAGE_RESIZE_THRESHOLD = 5 * 1024 * 1024  # 5 MB
AI_IMAGE_MAX_PX = 2048
MAX_TEXT_FILE_BYTES = 200_000
_TIMEZONE_CACHE: dict[tuple[float, float], Optional[str]] = {}
# The trip's records (handled below) plus everything else a person can change by hand (ai_app_sections).
RECORD_SECTIONS = set(ai_app_sections.RECORD_SECTIONS)
AI_SECTIONS = RECORD_SECTIONS | set(ai_app_sections.SECTIONS)
AI_ACTIONS = {"create", "update", "delete"}

SECTION_REQUIRED_FIELDS = {
    "travel": ("name",),
    "summary": (),
    "accommodation": ("name", "checkIn", "checkOut"),
    "flight": ("from", "to", "departureTime", "arrivalTime"),
    "carTrip": ("from", "to", "date"),
    "otherTransport": ("type", "from", "to"),
    "timeline": ("name", "date"),
    "souvenir": ("name", "category"),
    "photo": (),
}


def _is_gpx(filename: str) -> bool:
    return Path(filename).suffix.lower() == ".gpx"


def _readable_text(filename: str, mime_type: str, content: bytes) -> Optional[str]:
    """Text of files models cannot open themselves: calendar entries and Apple Wallet passes."""
    suffix = Path(filename).suffix.lower()
    if suffix == ".pkpass" or mime_type == "application/vnd.apple.pkpass":
        import io
        import zipfile
        try:
            with zipfile.ZipFile(io.BytesIO(content)) as archive, archive.open("pass.json") as file:
                return file.read(MAX_TEXT_FILE_BYTES).decode("utf-8", "replace")
        except (zipfile.BadZipFile, KeyError, RuntimeError):
            return None
    if suffix in (".ics", ".txt", ".csv", ".json", ".kml") or mime_type.startswith("text/"):
        return content[:MAX_TEXT_FILE_BYTES].decode("utf-8", "replace")
    return None


def _file_to_content_part(filename: str, mime_type: str, content: bytes) -> dict:
    import base64
    text = _readable_text(filename, mime_type, content)
    if text is not None:
        return {"type": "text", "text": f"File {Path(filename).name}:\n{text}"}
    b64 = base64.b64encode(content).decode("ascii")
    if mime_type.startswith("image/"):
        return {
            "type": "image_url",
            "image_url": {"url": f"data:{mime_type};base64,{b64}"},
        }
    return {
        "type": "file",
        "file": {
            "filename": Path(filename).name or "attachment.bin",
            "file_data": f"data:{mime_type};base64,{b64}",
        },
    }


def _resize_image_for_ai(file_bytes: bytes, max_px: int = AI_IMAGE_MAX_PX) -> bytes:
    import io
    from PIL import Image
    img = Image.open(io.BytesIO(file_bytes))
    if img.mode in ("RGBA", "P", "LA"):
        img = img.convert("RGB")
    w, h = img.size
    if max(w, h) > max_px:
        scale = max_px / max(w, h)
        img = img.resize((int(w * scale), int(h * scale)), Image.LANCZOS)
    out = io.BytesIO()
    img.save(out, format="JPEG", quality=85, optimize=True)
    return out.getvalue()


def _safe_temp_path(user_id: int, session_id: str, filename: str) -> Path:
    suffix = Path(filename).suffix[:16]
    safe_name = f"{uuid.uuid4().hex[:12]}{suffix}"
    base = settings.data_path / "assets" / "ai_uploads" / "tmp" / str(user_id) / session_id
    base.mkdir(parents=True, exist_ok=True)
    return base / safe_name


def _read_context(user_id: int, travel_id: Optional[str], mode: str, is_admin: bool = False, full: bool = True) -> dict:
    """What the model sees: the selected travel in full and, with ``full``, the whole
    application's current data (every travel with its records, plan, reminders,
    documents, pending changes, library, recordings, settings), read now."""
    ds = get_data_service(user_id)
    travels = ds.travels
    travel = ds.get_travel_by_id(travel_id) if travel_id else None
    if travel is not None:
        # Activities now live in currentActivities (the "expenses" table) — the
        # travel blob's own "timeline" key is dead migration-time backup, not
        # a live source, so don't show it to the AI as if it were current data.
        travel = {k: v for k, v in travel.items() if k != "timeline"}
    selected_transport = {}
    selected_activities = []
    selected_souvenirs = []
    selected_photos = []
    summary_metrics = None
    if travel_id:
        # Counted facts so a "summary" change quotes real numbers instead of guessing.
        summary_metrics = travel_summary_service.build_metrics(user_id, travel_id)
        selected_transport = {
            "flights": ds.get_flights_by_travel_id(travel_id),
            "carTrips": ds.get_car_trips_by_travel_id(travel_id),
            "other": ds.get_other_transports_by_travel_id(travel_id),
        }
        expense_items = ds.get_expense_items_by_travel_id(travel_id)
        selected_activities = [e for e in expense_items if e.get("kind") == "activity"]
        selected_souvenirs = [e for e in expense_items if e.get("kind") == "purchase"]
        selected_photos = ds.get_photos_by_travel_id(travel_id)
    if full:
        state = ai_app_sections.app_state(user_id, travel_id, is_admin)
        known = state.pop("travels")
    else:
        state, known = None, [
            {
                "id": t.get("id"),
                "name": t.get("name"),
                "startDate": t.get("startDate"),
                "endDate": t.get("endDate"),
                "countries": t.get("countries", []),
                "cities": visited_cities(t),
            }
            for t in travels
        ]
    if travel is not None:
        # shown in full under appState.currentPlan / currentPlanView
        travel = {k: v for k, v in travel.items() if k not in ("plan", "planView", "planViewPrevious")}
    context = {
        "mode": mode,
        "currentTravel": travel,
        "currentTransport": selected_transport,
        "currentActivities": selected_activities,
        "currentSouvenirs": selected_souvenirs,
        "currentPhotos": selected_photos,
        "currentSummary": (travel or {}).get("summary"),
        "computedMetrics": summary_metrics,
        "knownTravels": known,
    }
    if state is not None:
        context["appState"] = state
    return context


def _schema_instruction(mode: str, apply_policy: str) -> str:
    return f"""
You are the AI travel editor for Travels 2.0. You turn a user's prompt plus any
attached files into a structured draft of database changes. Use Polish for
human-facing text (title, summary, reason, warnings) but keep every JSON key and
enum value EXACTLY as written below.

Mode: {mode}
Default edit policy: {apply_policy}. If it is empty_only, only fill missing fields and never overwrite an existing non-empty value. If it is replace, you may change existing values the user asked you to change.

═══ OUTPUT — STRICT JSON ═══
Return exactly ONE JSON object and NOTHING else. No prose before or after, no
markdown code fences, no comments. It must be complete and syntactically valid:
- double-quote every key and string, escape inner quotes and newlines,
- no trailing commas, no single quotes, no NaN/Infinity, no numbers with units,
- every brace and bracket balanced. Re-read your output and close every bracket before finishing.
When the user asks for several things at once, emit one change object per item in
the "changes" array — keep each item's data complete but concise so the whole
object stays within the token budget. Never truncate mid-object.

Return this exact JSON shape:
{{
  "travelId": "existing travel id if known, else null",
  "summary": "krótkie podsumowanie po polsku",
  "confidence": 0.0,
  "changes": [
    {{
      "id": "stable short id (change_1, change_2, ...)",
      "enabled": true,
      "section": "{'|'.join(sorted(AI_SECTIONS))}",
      "action": "create|update|delete",
      "targetId": "existing object id for update/delete, otherwise null",
      "title": "krótki tytuł podglądu",
      "reason": "dlaczego proponujesz tę zmianę",
      "attachmentIds": ["ids of uploaded attachments used by this change"],
      "data": {{}}
    }}
  ],
  "warnings": []
}}

═══ COMPLETENESS — fill every field you can ═══
For each change populate EVERY field for which you can derive a value from the
prompt, the attachments, the current database context, or general knowledge
(airports, airlines, aircraft, geography, timezones). Do not leave a field out
just because the user did not mention it — infer it. Only omit a field when its
value is genuinely unknown and cannot be inferred. For updates, start from the
object shown in the database context and carry over EVERY existing field, then
apply the requested edits on top — never drop callsign, registration,
coordinates, timezone, duration, distance, gpxUrl or any other stored field.

═══ pricePln and currencyConversion — never set these yourself ═══
pricePln and its currencyConversion metadata are always recalculated server-side from price+currency using live
exchange rates, for every section (accommodation, flight, carTrip,
otherTransport, purchase). Provide price and currency; omit pricePln, currencyConversion and currencyConversions entirely,
both on create and on update. If a stored object already has a pricePln value,
still do not repeat or "correct" it — leave it out of your data and the server
will recompute it from price+currency.

═══ dates and times — local, verbatim, never converted ═══
Every date/time field is the literal LOCAL wall-clock value at the place the
event happened — copy it exactly as the user stated it or as read from an
attachment (ticket, receipt, boarding pass, itinerary). Never convert between
timezones, never shift to UTC, never shift to the traveler's home timezone,
even when you know the IANA timezone. Where a "timezone" field exists alongside
a time, it is metadata describing what that local time means — not an
instruction to convert the time to it.

Markdown text:
- All user-facing long text fields may contain Markdown: description, notes, reason, summary.
- Preserve intentional line breaks. Use paragraphs, bullet lists, numbered lists, headings, bold text and links when they improve readability.
- When asked to regenerate Markdown, rewrite only the relevant long text fields and keep facts, dates, prices, coordinates and IDs unchanged.

Use these data contracts (keys exact; fill every field you can infer):

travel: name, description, startDate(YYYY-MM-DD), endDate(YYYY-MM-DD), countries[], participants[], tags[], visitedCities[{{country, city, dates[]}}], coverImage, attachments[].

accommodation: name, city, address, timezone(IANA), coordinates([lat, lng] number array), checkIn(ISO local datetime — booked/reserved), checkOut(ISO local datetime — booked/reserved), actualCheckIn(ISO local datetime, optional — only set if the user/attachment states the real arrival differed from the booking, e.g. late check-in), actualCheckOut(ISO local datetime, optional — only set if the real departure differed from the booking), price(number), currency, beds(number), floor(number), checkInType(string), provider(provider name e.g. Booking.com/Airbnb), offerlink(URL), wifi(bool), kitchen(bool), airConditioning(bool), washingMachine(bool), elevator(bool), balcony(bool), notes, photos([]), attachments[].
When actualCheckIn/actualCheckOut are present, the rest of the app treats them as the real check-in/check-out time (timeline, nights, statistics) instead of checkIn/checkOut — leave them unset when the actual times match the booking.

flight: from{{city,airport(IATA),country,timezone(IANA name),coordinates([lat,lon])}}, to{{city,airport(IATA),country,timezone(IANA name),coordinates([lat,lon])}}, departureTime(ISO local airport time), arrivalTime(ISO local airport time), duration(minutes number), distance(km number), flightNumber(e.g. LO123), callsign(ATC callsign e.g. LOT123, usually airline ICAO + number), airline, aircraft(type e.g. Boeing 737-800), registration(tail number e.g. SP-LVA), seatNumber, class(Economy|Premium Economy|Business|First), price(number), currency, notes, ticketUrls([]), gpxUrl, gpxStats, csvFile, attachments[].
Booking details — on accommodation, flight, carTrip and otherTransport, only when the source states them: bookingRef(confirmation number / PNR), paymentDue(YYYY-MM-DD — date by which the rest must be paid), amountDue(number — what is still to be paid, in the record's currency), freeCancelUntil(ISO local datetime — end of free cancellation); flight also checkInOpens(ISO local airport time when online check-in opens). Never derive these dates yourself.

For every flight always provide both airport IATA codes, coordinates, IANA timezones, duration and distance. Treat these as required technical fields even when the user did not mention them; derive them from airport data and the schedule.

carTrip: from(city name), to(city name), date(YYYY-MM-DD), departureTime(HH:MM), arrivalDate(YYYY-MM-DD only if different day), arrivalTime(HH:MM), vehicle(car model), owner(vehicle owner/rental company), driver, fromCoordinates([lat,lon]), toCoordinates([lat,lon]), distance(km number), tripCost(number), tripCurrency, fuelCost(number), fuelCurrency, notes, ticketUrls([]), gpxUrl, gpxStats, attachments[].
GPX for carTrip: extract ONLY distance. Do NOT use GPX timestamps — they are unreliable for car trips. Fill times only from tickets/plans.

otherTransport: type(one of enums.transportTypes — English slug only), from, to, fromCoordinates([lat,lng]), toCoordinates([lat,lng]), timezone(IANA), departureTime(ISO), arrivalTime(ISO), duration(minutes number), distance(km number), operator, price(number), currency, notes, ticketUrls([]), gpxUrl, gpxStats, attachments[].

timeline(activity): date(YYYY-MM-DD), time(HH:MM), name, description, location, address, coordinates([lat,lng]), category(one of enums.activityCategories), subcategory, price(number), currency, paymentMethod(one of enums.paymentMethods), notes, photos([]), attachments[], linkedTransports([{{id, type(flight|car_trip|other), label}}]) — an activity may link multiple transports, sharedCost(bool).

purchase (use internal section="souvenir"): name, category(one of enums.purchaseCategories), country, location, coordinates([lat,lng]), date(YYYY-MM-DD), price(number), currency, shop, recipient, description, notes, tags([]), imagePath, attachments[]. Classify visas and electronic travel authorizations such as eTA and ESTA as category="Wiza".

photo: description, date(YYYY-MM-DD), time(HH:MM), location, coordinates([lat,lng]), tags([]), camera, lens, focalLength, aperture, shutterSpeed, iso(number), people([]), url or imagePath, attachments[].

summary (factual write-up stored on the travel; always action="update", no targetId):
headline, lead, narrative(Markdown), phases[{{label, dateFrom, dateTo, description}}],
route[{{order, city, country, arrival, departure, nights, transportIn, whatWasDone[]}}],
places[{{city, country, region, intro, history, layout, rhythm, gettingAround,
landmarks[{{name, type, whatItIs, builtWhen, whyItMatters, visitedByUs}}],
localFood[{{dish, description, whereFrom}}], nearby[{{name, distanceKm, whatItIs}}], facts[]}}],
attractions[{{expenseItemId, name, city, whatItIs, history, whatToSee[],
practical{{opening, tickets, howLong, tips[]}}, facts[]}}],
seasonContext, culture{{languageNotes, etiquette[], customs[], religion, artAndArchitecture, musicAndFilm}},
events[{{name, when, city, description, happenedDuringTrip}}],
context{{economy, dailyLife, recentHistory}},
practical{{currency{{code, notes}}, payments, language, connectivity, power{{plug, voltage}},
transportBetweenCities[], openingHours, tipping, safetyNotes, healthNotes, timezone, entryRules}},
glossary[{{term, meaning}}].
Editorial rules for summary — these are hard constraints:
- Write about the SPECIFIC cities and objects of this travel, never about the country in general.
  Forbidden openings: "Italy is a country…", "In Japan it is worth…". Forbidden: any paragraph that
  would fit an arbitrary other trip to the same country.
- Every place description must name real districts, streets, squares, buildings, rivers or hills and
  give concrete facts (founding date, function, scale, why it matters).
- Never invent. If you have no facts about a place, return null for that field instead of filler.
- No ratings, scores or opinion adjectives ("beautiful", "amazing", "worth it") — state what a thing is.
- Do not compute trip statistics; they are supplied and recalculated server-side.
- The `climate` section is filled from weather APIs server-side — never emit it.

Attachment handling — for each attachment set attachmentIds on the correct change:
- flight / carTrip / otherTransport: tickets, boarding passes, PDFs → saved to ticketUrls[]; set attachmentIds on the transport change.
- accommodation: images → photos[]; PDFs/documents → attachments[]; set attachmentIds on the accommodation change.
- timeline (activity): images → photos[]; PDFs/receipts → attachments[]; set attachmentIds on the timeline change.
- purchase (internal section="souvenir"): first image → saved as imagePath; other files → attachments[]; set attachmentIds on the purchase change.
- photo: each image → creates a separate photo record automatically; set attachmentIds on a photo change (one per image or one for all if metadata is shared).
A single attachment can appear in attachmentIds of multiple changes if it serves multiple purposes (e.g. a boarding pass creates a flight AND appears as a timeline event photo).
User purpose hints tell you the intended section — use them to guide assignment even if file content is ambiguous.

For edit mode:
- Use update when changing an existing object; include targetId from the database context.
- Use delete when removing an existing object; include targetId from the database context.
- Do not recreate an existing object when a matching id exists — use update instead.
- For update data, include the changed fields plus any field you are enriching; omitted fields keep their current stored value.

If auto mode is used, choose the most likely travelId from knownTravels based on dates, countries, or names mentioned.

═══ CURRENT DATA — always refer to what exists ═══
The database context below is read now. knownTravels lists every travel with the ids and key fields of its records
(far-away travels may show only recordCounts); currentTravel/currentTransport/currentActivities/... hold the selected
travel in full and appState holds the rest of the application (currentPlan, currentPlanView, reminders, documents,
pendingChanges, library, recordings, tripPlans, settings). Use update/delete with the ids shown there; never invent an id
and never create a record that already exists. A change to another travel than the selected one is not possible in
one draft: say so in warnings.
Dates must be ISO YYYY-MM-DD. Date-times as ISO strings (YYYY-MM-DDTHH:MM or YYYY-MM-DD HH:MM).

""" + app_schema.app_context() + "\n\n" + ai_app_sections.describe() + """

When the short contracts above and the FIELD CATALOGUE differ, the FIELD CATALOGUE wins (it is generated from
the app's forms). Fields marked [server] are recomputed — send them only where the contracts above ask for them.
"""


def _timezone_for_coordinates(coordinates: list) -> Optional[str]:
    try:
        lat, lon = float(coordinates[0]), float(coordinates[1])
    except (TypeError, ValueError, IndexError):
        return None
    key = (round(lat, 4), round(lon, 4))
    if key in _TIMEZONE_CACHE:
        return _TIMEZONE_CACHE[key]
    params = parse.urlencode({"latitude": lat, "longitude": lon, "timezone": "auto", "forecast_days": 1})
    try:
        req = request.Request(f"https://api.open-meteo.com/v1/forecast?{params}", headers={"User-Agent": USER_AGENT})
        with request.urlopen(req, timeout=8) as resp:
            timezone_name = json.loads(resp.read().decode("utf-8")).get("timezone")
    except Exception:
        timezone_name = None
    _TIMEZONE_CACHE[key] = timezone_name
    return timezone_name


def _flight_distance_km(start: list, end: list) -> Optional[int]:
    try:
        lat1, lon1 = map(float, start[:2])
        lat2, lon2 = map(float, end[:2])
    except (TypeError, ValueError):
        return None
    radius_km = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(radius_km * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a)))


def _flight_duration_minutes(data: dict) -> Optional[int]:
    try:
        departure = datetime.fromisoformat(str(data["departureTime"]).replace("Z", "+00:00"))
        arrival = datetime.fromisoformat(str(data["arrivalTime"]).replace("Z", "+00:00"))
        if departure.tzinfo is None:
            departure = departure.replace(tzinfo=ZoneInfo(data["from"]["timezone"]))
        if arrival.tzinfo is None:
            arrival = arrival.replace(tzinfo=ZoneInfo(data["to"]["timezone"]))
        minutes = round((arrival - departure).total_seconds() / 60)
        return minutes if minutes >= 0 else None
    except (KeyError, TypeError, ValueError):
        return None


def _enrich_flight_data(data: dict) -> dict:
    result = dict(data)
    airports = get_airports()
    for key in ("from", "to"):
        endpoint = dict(result.get(key) or {})
        code = str(endpoint.get("airport") or "").upper().strip()
        reference = airports.get(code) or {}
        if code:
            endpoint["airport"] = code
        for field in ("city", "country", "coordinates"):
            if not endpoint.get(field) and reference.get(field):
                endpoint[field] = reference[field]
        if not endpoint.get("timezone") and endpoint.get("coordinates"):
            endpoint["timezone"] = _timezone_for_coordinates(endpoint["coordinates"])
        result[key] = {k: v for k, v in endpoint.items() if v is not None}

    if not result.get("distance"):
        result["distance"] = _flight_distance_km(result.get("from", {}).get("coordinates"), result.get("to", {}).get("coordinates"))
    duration = _flight_duration_minutes(result)
    if duration is not None:
        result["duration"] = duration
    return {k: v for k, v in result.items() if v is not None}


def _before_for_change(user_id: int, travel_id: Optional[str], change: dict, is_admin: bool = False) -> Optional[dict]:
    if str(change.get("action", "create")).lower() not in {"update", "delete"}:
        return None
    section = change.get("section")
    data = dict(change.get("data") or {})
    target_id = _target_id(change, data)
    extra = ai_app_sections.get(str(section))
    if extra:
        try:
            return extra.before(ai_app_sections.Ctx(user_id, travel_id, is_admin), target_id, data)
        except (ai_app_sections.SectionError, LookupError):
            return None
    if section == "travel" and travel_id:
        return _get_travel_raw(user_id, travel_id)
    if section == "summary" and travel_id:
        return (_get_travel_raw(user_id, travel_id) or {}).get("summary") or {}
    table = {
        "flight": "flights",
        "carTrip": "car_trips",
        "otherTransport": "other_transports",
        "timeline": "expenses",
        "souvenir": "expenses",
        "photo": "photos",
    }.get(section)
    if table and target_id:
        return _get_table_record_raw(user_id, table, target_id)
    if section == "accommodation" and travel_id and target_id:
        travel = _get_travel_raw(user_id, travel_id) or {}
        return _get_embedded_record(travel, "accommodation", target_id)
    return None


async def create_ai_draft(user_id: int, mode: str, travel_id: Optional[str], prompt: str, apply_policy: str, files: list, purposes: Optional[list] = None, incoming: Optional[dict] = None, is_admin: bool = False, assistant: Optional[dict] = None) -> dict:
    """``incoming`` (``{instructions, context}``) is given when the text comes from
    outside, such as an e-mail, and the result goes to the pool of pending changes.
    ``assistant`` (``{rules, context, history}``) is given by the Assistant's chat: the
    model also answers in ``reply`` and may ask for ``tasks`` (see assistant_service)."""
    from .ai_providers import chat, resolve
    from .text_style import NO_DASH_RULE

    provider = resolve("main")
    model = provider["model"]

    session_id = uuid.uuid4().hex[:16]
    attachments = []
    content_parts: list[dict] = [{
        "type": "text",
        "text": (
            _schema_instruction(mode, apply_policy)
            + "\n\n" + NO_DASH_RULE
            + "\n\nDatabase context:\n"
            # Messages from outside only ever become record proposals (pool), so they skip the rest of the app.
            + json.dumps({**_read_context(user_id, travel_id, mode, is_admin, full=not incoming), **(incoming["context"] if incoming else {}),
                          **((assistant or {}).get("context") or {})}, ensure_ascii=False, default=str)
            + ("\n\n" + assistant["rules"] + "\n\nConversation so far (oldest first):\n" + (assistant.get("history") or "(this is the first message)") if assistant else "")
            + "\n\n" + (incoming["instructions"] if incoming else ("The person's new message:\n" if assistant else "User prompt:\n"))
            + (prompt or "")
        ),
    }]

    for i, upload in enumerate(files):
        filename = upload.filename or "attachment.bin"
        file_bytes = await upload.read()
        if len(file_bytes) > MAX_AI_FILE_BYTES:
            raise ValueError(f"File too large: {filename}")
        mime_type = upload.content_type or mimetypes.guess_type(filename)[0] or "application/octet-stream"
        raw_purpose = (purposes[i] if purposes and i < len(purposes) else None) or "auto"

        # Normalize gpx purpose — may carry transport type: "gpx:pieszo" → purpose="gpx", transport_type="pieszo"
        gpx_transport_type = ""
        if raw_purpose.startswith("gpx"):
            if ":" in raw_purpose:
                gpx_transport_type = raw_purpose.split(":", 1)[1]
            purpose = "gpx"
        else:
            purpose = raw_purpose

        is_gpx_file = _is_gpx(filename) or purpose == "gpx"

        local_path = _safe_temp_path(user_id, session_id, filename)
        local_path.write_bytes(file_bytes)
        ai_bytes = file_bytes
        ai_mime = mime_type
        resized_note = ""
        if mime_type.startswith("image/") and len(file_bytes) > AI_IMAGE_RESIZE_THRESHOLD:
            try:
                ai_bytes = _resize_image_for_ai(file_bytes)
                ai_mime = "image/jpeg"
                resized_note = f" [original {len(file_bytes) // 1024}KB, resized to {len(ai_bytes) // 1024}KB for AI]"
            except Exception:
                pass
        attachment_id = uuid.uuid4().hex[:10]
        attachments.append({
            "id": attachment_id,
            "filename": filename,
            "mimeType": mime_type,
            "size": len(file_bytes),
            "localPath": str(local_path),
            "purpose": purpose,
            "isGpx": is_gpx_file,
            "gpxTransportType": gpx_transport_type,
        })

        if is_gpx_file:
            # Parse GPX stats and inject as text — don't send binary to AI
            gpx_stats_text = ""
            try:
                stats = editor_service.parse_gpx(file_bytes)
                parts = []
                if stats.get("distanceKm"):
                    parts.append(f"distance={stats['distanceKm']:.2f}km")
                if stats.get("durationMin"):
                    h, m = divmod(int(stats["durationMin"]), 60)
                    parts.append(f"duration={f'{h}h{m:02d}min' if h else f'{m}min'}")
                if stats.get("startCoord"):
                    c = stats["startCoord"]
                    parts.append(f"startCoord=[{c[0]:.5f},{c[1]:.5f}]")
                if stats.get("endCoord"):
                    c = stats["endCoord"]
                    parts.append(f"endCoord=[{c[0]:.5f},{c[1]:.5f}]")
                if stats.get("elevationGainM"):
                    parts.append(f"elevGain={stats['elevationGainM']:.0f}m")
                if parts:
                    gpx_stats_text = " [" + ", ".join(parts) + "]"
            except Exception:
                pass
            transport_hint = f" (transport type: {gpx_transport_type})" if gpx_transport_type else ""
            purpose_hint = (
                f"GPS track file{transport_hint} — create an otherTransport record. "
                f"Use startCoord/endCoord for fromCoordinates/toCoordinates, set distance and duration from stats. "
                f"Set type={gpx_transport_type or 'walk'}.{gpx_stats_text}"
            )
            content_parts[0]["text"] += f"\n\nAttachment {attachment_id}: {filename} (GPX track, {len(file_bytes)} bytes){gpx_stats_text} — user purpose: {purpose_hint}"
            # Do NOT add GPX binary to content_parts — stats in text are sufficient
        else:
            purpose_hint = {
                "auto": "classify automatically",
                "context": "read-only context for AI — do NOT save to database, do NOT include in attachmentIds",
                "photo": "save as gallery photo (section=photo)",
                "transport": "save as transport ticket (section=flight/carTrip/otherTransport, attach as ticketUrls)",
                "souvenir": "save as souvenir (section=souvenir)",
                "accommodation": "save as accommodation photo (section=accommodation)",
            }.get(purpose, "classify automatically")
            content_parts[0]["text"] += f"\n\nAttachment {attachment_id}: {filename} ({mime_type}, {len(file_bytes)} bytes{resized_note}) — user purpose: {purpose_hint}"
            content_parts.append(_file_to_content_part(filename, ai_mime, ai_bytes))

    payload = {
        "model": model,
        "temperature": provider["temperature"],
        # Explicit cap so OpenRouter doesn't reserve the model's full output
        # allowance (64k on some models) when checking available credits. Larger
        # than before so multi-item requests don't get truncated into broken JSON.
        "max_tokens": 32000,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": "You produce strict, complete, valid JSON travel-editor drafts."},
            {"role": "user", "content": content_parts},
        ],
        "plugins": [{"id": "file-parser", "pdf": {"engine": "mistral-ocr"}}],
        "web": not incoming,  # never for text from outside (see web_search)
    }
    # Takes up to minutes; the server keeps answering others meanwhile.
    response = await run_in_threadpool(chat, provider, payload)
    from .ai_usage_service import record_usage, response_cost
    record_usage(user_id, response_cost(response), "mail" if incoming else ("assistant" if assistant else "ai_editor_draft"), {"model": model, "provider": provider["id"]})
    choice = (response.get("choices") or [{}])[0]
    message = choice.get("message", {}).get("content") or "{}"
    draft = _extract_json(message)
    truncated = choice.get("finish_reason") == "length"
    draft.setdefault("travelId", travel_id)
    draft.setdefault("summary", "")
    draft.setdefault("confidence", 0)
    draft.setdefault("changes", [])
    draft.setdefault("warnings", [])
    if not isinstance(draft.get("reply"), str):
        draft["reply"] = ""
    if not isinstance(draft.get("tasks"), list):
        draft["tasks"] = []
    if not isinstance(draft.get("changes"), list):
        draft["changes"] = []
    draft["changes"] = [c for c in draft["changes"] if isinstance(c, dict)]
    if not isinstance(draft.get("warnings"), list):
        draft["warnings"] = []
    if truncated:
        draft["warnings"].append(
            t("Odpowiedź AI była długa i mogła zostać skrócona. Sprawdź, czy wszystkie pozycje są kompletne, "
              "a w razie potrzeby podziel polecenie na mniejsze części.")
        )
    for change in draft["changes"]:
        before = _before_for_change(user_id, draft.get("travelId"), change, is_admin)
        if before:
            change["before"] = before
        # canonical option values and keys before the user reviews the draft (see app_schema)
        if str(change.get("action", "create")).lower() != "delete" and isinstance(change.get("data"), dict):
            change["data"], notes = app_schema.normalize_record(str(change.get("section") or ""), change["data"])
            draft["warnings"].extend(f"{change.get('id')}: {n}" for n in notes)
        if change.get("section") != "flight" or str(change.get("action", "create")).lower() == "delete":
            continue
        data = dict(change.get("data") or {})
        target_id = _target_id(change, data)
        if target_id:
            existing = _get_table_record_raw(user_id, "flights", target_id) or {}
            data = _merge_update(existing, data, "replace")
        change["data"] = _enrich_flight_data(data)
    manifest_dir = settings.data_path / "assets" / "ai_uploads" / "tmp" / str(user_id) / session_id
    manifest_dir.mkdir(parents=True, exist_ok=True)
    (manifest_dir / "manifest.json").write_text(json.dumps(attachments), encoding="utf-8")
    draft["attachments"] = [
        {
            "id": item["id"],
            "filename": item["filename"],
            "mimeType": item["mimeType"],
            "size": item["size"],
            "purpose": item.get("purpose", "auto"),
        }
        for item in attachments
    ]
    draft["sessionId"] = session_id
    draft["mode"] = mode
    draft["applyPolicy"] = apply_policy
    for i, change in enumerate(draft["changes"]):
        change.setdefault("id", f"change_{i + 1}")
        change.setdefault("enabled", True)
        change.setdefault("attachmentIds", [])
        change.setdefault("data", {})
    claimed = {str(aid) for change in draft["changes"] for aid in change.get("attachmentIds", [])}
    for item in attachments:
        if item["id"] in claimed or item.get("purpose") == "context":
            continue
        if item.get("purpose") == "photo" and str(item.get("mimeType", "")).startswith("image/"):
            draft["changes"].append({
                "id": f"attachment_photo_{item['id']}",
                "enabled": True,
                "section": "photo",
                "action": "create",
                "targetId": None,
                "title": t("Dodaj zdjęcie {name}", name=item["filename"]),
                "reason": "Plik oznaczono jako zdjęcie do galerii.",
                "attachmentIds": [item["id"]],
                "data": {"description": Path(item["filename"]).stem},
            })
        elif item.get("isGpx") and item.get("purpose") == "gpx":
            stats = editor_service.parse_gpx(Path(item["localPath"]).read_bytes())
            start = stats.get("startCoord") or []
            end = stats.get("endCoord") or []
            draft["changes"].append({
                "id": f"attachment_gpx_{item['id']}",
                "enabled": True,
                "section": "otherTransport",
                "action": "create",
                "targetId": None,
                "title": t("Dodaj trasę GPX {name}", name=item["filename"]),
                "reason": "Plik GPX nie został przypisany przez model, więc utworzono bezpieczną propozycję trasy.",
                "attachmentIds": [item["id"]],
                "data": {
                    "type": item.get("gpxTransportType") or "walk",
                    "from": "Początek trasy",
                    "to": "Koniec trasy",
                    "fromCoordinates": start,
                    "toCoordinates": end,
                    "distance": stats.get("distanceKm"),
                    "duration": stats.get("durationMin"),
                    "notes": f"Trasa zaimportowana z {item['filename']}",
                },
            })
    draft["validation"] = validate_ai_draft(user_id, draft, is_admin=is_admin)
    return draft


def _load_temp_attachment(user_id: int, draft: dict, attachment_id: str) -> Optional[dict]:
    manifest_items = []
    for session_id in draft.get("sessionIds") or [draft.get("sessionId")]:
        if not session_id:
            continue
        manifest_path = settings.data_path / "assets" / "ai_uploads" / "tmp" / str(user_id) / Path(session_id).name / "manifest.json"
        try:
            manifest_items += json.loads(manifest_path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue

    for item in manifest_items:
        if item.get("id") != attachment_id:
            continue
        path = Path(item.get("localPath", "")).resolve()
        base = (settings.data_path / "assets" / "ai_uploads" / "tmp" / str(user_id)).resolve()
        try:
            path.relative_to(base)
        except ValueError:
            return None
        if not path.exists() or not path.is_file():
            return None
        return {**item, "bytes": path.read_bytes()}
    return None


def _store_attachment(user_id: int, travel_id: str, attachment: dict, subfolder: str) -> str:
    return editor_service.upload_image(
        user_id=user_id,
        travel_id=travel_id,
        file_bytes=attachment["bytes"],
        filename=attachment.get("filename") or "attachment.bin",
        subfolder=subfolder,
    )


def _store_flight_csv(user_id: int, flight_id: str, attachment: dict) -> str:
    safe_name = f"{flight_id}_{uuid.uuid4().hex[:8]}.csv"
    dest_dir = settings.data_path / "data" / "loty_fr24" / str(user_id)
    dest_dir.mkdir(parents=True, exist_ok=True)
    (dest_dir / safe_name).write_bytes(attachment["bytes"])
    csv_file = f"./data/loty_fr24/{user_id}/{safe_name}"
    current = _get_table_record_raw(user_id, "flights", flight_id)
    if current is None:
        raise ValueError("Nie znaleziono lotu dla pliku CSV")
    current["csvFile"] = csv_file
    if not editor_service.update_flight(user_id, flight_id, current):
        raise ValueError("Nie udało się przypisać pliku CSV do lotu")
    return csv_file


def _is_empty(value: Any) -> bool:
    return value is None or value == "" or value == [] or value == {}


def _merge_empty(existing: dict, incoming: dict) -> dict:
    result = dict(existing)
    for key, value in incoming.items():
        if key == "id":
            continue
        if isinstance(result.get(key), dict) and isinstance(value, dict):
            result[key] = _merge_empty(result[key], value)
            continue
        if _is_empty(result.get(key)) and not _is_empty(value):
            result[key] = value
    return result


def _merge_update(existing: dict, incoming: dict, apply_policy: str) -> dict:
    if apply_policy == "empty_only":
        return _merge_empty(existing, incoming)
    result = dict(existing)
    for key, value in incoming.items():
        if key == "id":
            continue
        if isinstance(result.get(key), dict) and isinstance(value, dict):
            result[key] = _merge_update(result[key], value, apply_policy)
            continue
        if not _is_empty(value):
            result[key] = value
    return result


def _get_travel_raw(user_id: int, travel_id: str) -> Optional[dict]:
    with db() as conn:
        row = conn.execute("SELECT data FROM travels WHERE id=? AND user_id=?", (travel_id, user_id)).fetchone()
    return json.loads(row["data"]) if row else None


def _target_id(change: dict, data: dict) -> Optional[str]:
    target = change.get("targetId") or change.get("target_id") or data.get("id") or data.get("_id")
    return str(target) if target else None


def _get_table_record_raw(user_id: int, table: str, item_id: str) -> Optional[dict]:
    with db() as conn:
        row = conn.execute(f"SELECT data FROM {table} WHERE id=? AND user_id=?", (item_id, user_id)).fetchone()
    return json.loads(row["data"]) if row else None


def _get_embedded_record(travel: dict, key: str, item_id: str) -> Optional[dict]:
    for item in travel.get(key, []) or []:
        if item.get("id") == item_id or item.get("_id") == item_id:
            return dict(item)
    return None


def _purpose_matches_section(purpose: str, section: str) -> bool:
    mapping = {
        "photo": {"photo"},
        "transport": {"flight", "carTrip", "otherTransport"},
        "flight": {"flight"},
        "carTrip": {"carTrip"},
        "otherTransport": {"otherTransport"},
        "timeline": {"timeline"},
        "souvenir": {"souvenir"},
        "accommodation": {"accommodation"},
    }
    return section in mapping.get(purpose, set())


def _attach_to_data(user_id: int, travel_id: str, draft: dict, change: dict) -> dict:
    data = dict(change.get("data") or {})
    attachment_ids = change.get("attachmentIds") or []
    all_attachments_meta = draft.get("attachments") or []
    # context-purpose files are read-only for AI — never save to database
    storable = {a["id"] for a in all_attachments_meta if a.get("purpose") != "context"}
    attachment_ids = [aid for aid in attachment_ids if aid in storable]
    extra_ids = [
        a["id"] for a in all_attachments_meta
        if a.get("id") not in attachment_ids
        and a.get("purpose") != "context"
        and _purpose_matches_section(a.get("purpose", "auto"), change.get("section", ""))
    ]
    all_ids = attachment_ids + extra_ids
    attachments = [_load_temp_attachment(user_id, draft, aid) for aid in all_ids]
    attachments = [a for a in attachments if a]
    section = change.get("section")
    if attachments and str(change.get("action")).lower() == "update":
        # New files join the ones the record already has.
        current = _before_for_change(user_id, travel_id, change) or {}
        for key in ("ticketUrls", "photos", "attachments"):
            data[key] = data.get(key) or current.get(key)

    if section in ("flight", "carTrip", "otherTransport") and attachments:
        ticket_atts = [
            a for a in attachments
            if not a.get("isGpx")
            and not _is_gpx(a.get("filename", ""))
            and not (section == "flight" and str(a.get("filename", "")).lower().endswith(".csv"))
        ]
        if ticket_atts:
            urls = [_store_attachment(user_id, travel_id, a, "tickets") for a in ticket_atts]
            data["ticketUrls"] = [*(data.get("ticketUrls") or []), *urls]
    elif section == "accommodation" and attachments:
        images = [a for a in attachments if str(a.get("mimeType", "")).startswith("image/")]
        documents = [a for a in attachments if a not in images]
        if images:
            urls = [_store_attachment(user_id, travel_id, a, "accommodation") for a in images]
            data["photos"] = [*(data.get("photos") or []), *urls]
        if documents:
            urls = [_store_attachment(user_id, travel_id, a, "attachments") for a in documents]
            data["attachments"] = [*(data.get("attachments") or []), *urls]
    elif section == "timeline" and attachments:
        images = [a for a in attachments if str(a.get("mimeType", "")).startswith("image/")]
        documents = [a for a in attachments if a not in images]
        if images:
            urls = [_store_attachment(user_id, travel_id, a, "timeline") for a in images]
            data["photos"] = [*(data.get("photos") or []), *urls]
        if documents:
            urls = [_store_attachment(user_id, travel_id, a, "attachments") for a in documents]
            data["attachments"] = [*(data.get("attachments") or []), *urls]
    elif section == "souvenir" and attachments:
        first_image = next((a for a in attachments if str(a.get("mimeType", "")).startswith("image/")), None)
        if first_image:
            data["imagePath"] = _store_attachment(user_id, travel_id, first_image, "souvenirs")
        documents = [a for a in attachments if a is not first_image]
        if documents:
            urls = [_store_attachment(user_id, travel_id, a, "attachments") for a in documents]
            data["attachments"] = [*(data.get("attachments") or []), *urls]
    elif attachments:
        urls = [_store_attachment(user_id, travel_id, a, "attachments") for a in attachments]
        if urls:
            data["attachments"] = [*(data.get("attachments") or []), *urls]
    return data


def _upload_route_files_for_change(user_id: int, draft: dict, change: dict, transport_type: str, item_id: str) -> list[dict]:
    """Attach GPX and FlightRadar24 CSV route files to created or updated transport."""
    all_meta = draft.get("attachments") or []
    change_ids = set(change.get("attachmentIds") or [])
    # Route files must be explicitly assigned to this change. This avoids linking
    # one GPX track to every transport proposed in the same draft.
    attached: list[dict] = []
    for aid in change_ids:
        att = _load_temp_attachment(user_id, draft, aid)
        if att and (_is_gpx(att.get("filename", "")) or att.get("isGpx")):
            result = editor_service.upload_gpx(user_id, transport_type, item_id, att["bytes"], att["filename"])
            if not result:
                raise ValueError(f"Nie udało się przypisać GPX: {att['filename']}")
            attached.append({"id": aid, "kind": "gpx", "url": result.get("url")})
        elif att and transport_type == "flight" and str(att.get("filename", "")).lower().endswith(".csv"):
            attached.append({"id": aid, "kind": "csv", "url": _store_flight_csv(user_id, item_id, att)})
    return attached


def _needs_travel(change: dict) -> bool:
    extra = ai_app_sections.get(str(change.get("section")))
    return extra is None or extra.scope == "travel"


def validate_ai_draft(user_id: int, draft: dict, accepted_change_ids: Optional[list[str]] = None, is_admin: bool = False) -> dict:
    """Preflight the complete operation so invalid AI output cannot partially edit the database."""
    errors: list[str] = []
    warnings: list[str] = []
    changes = draft.get("changes")
    if not isinstance(changes, list):
        return {"valid": False, "errors": ["Brak poprawnej listy zmian."], "warnings": []}
    accepted = set(accepted_change_ids or [str(c.get("id")) for c in changes if c.get("enabled", True)])
    known_attachments = {str(a.get("id")) for a in draft.get("attachments", []) if a.get("id")}
    seen_ids: set[str] = set()
    claimed_attachments: set[str] = set()
    travel_id = draft.get("travelId")
    if travel_id and _get_travel_raw(user_id, str(travel_id)) is None:
        errors.append("Wybrana podróż nie istnieje albo nie należy do bieżącego użytkownika.")

    for index, change in enumerate(changes):
        change_id = str(change.get("id") or f"change_{index + 1}")
        change["id"] = change_id
        if change_id in seen_ids:
            errors.append(f"Powtórzony identyfikator zmiany: {change_id}.")
        seen_ids.add(change_id)
        if change_id not in accepted:
            continue
        section = change.get("section")
        action = str(change.get("action") or "create").lower()
        data = change.get("data")
        if section not in AI_SECTIONS:
            errors.append(f"{change_id}: nieobsługiwana sekcja „{section}”.")
            continue
        if action not in AI_ACTIONS:
            errors.append(f"{change_id}: nieobsługiwana operacja „{action}”.")
        if not isinstance(data, dict):
            errors.append(f"{change_id}: dane zmiany muszą być obiektem.")
            continue
        extra = ai_app_sections.get(section)
        if extra:
            if action not in extra.actions:
                errors.append(f"{change_id}: {section} pozwala tylko na: {', '.join(extra.actions)}.")
                continue
            if extra.admin_only and not is_admin:
                errors.append(f"{change_id}: tę zmianę może zatwierdzić tylko administrator.")
                continue
            if extra.scope == "travel" and not travel_id:
                errors.append(f"{change_id}: ta zmiana wymaga istniejącej podróży.")
                continue
            target_id = _target_id(change, data)
            if action != "create" and not target_id and not extra.single:
                errors.append(f"{change_id}: operacja {action} wymaga targetId.")
                continue
            ctx = ai_app_sections.Ctx(user_id, str(travel_id) if travel_id else None, is_admin)
            if action in {"update", "delete"} and _before_for_change(user_id, travel_id, change, is_admin) is None:
                errors.append(f"{change_id}: wskazany rekord nie istnieje albo nie należy do użytkownika.")
                continue
            if action == "create":
                missing = [f for f in extra.required if _is_empty(data.get(f))]
                if missing:
                    errors.append(f"{change_id}: brakuje pól: {', '.join(missing)}.")
                    continue
            if extra.check:
                try:
                    extra.check(ctx, action, target_id, data)
                except ai_app_sections.SectionError as exc:
                    errors.append(f"{change_id}: {exc}")
            continue
        missing_attachment_ids = set(map(str, change.get("attachmentIds") or [])) - known_attachments
        claimed_attachments.update(map(str, change.get("attachmentIds") or []))
        if missing_attachment_ids:
            errors.append(f"{change_id}: brak plików {', '.join(sorted(missing_attachment_ids))}.")
        target_id = _target_id(change, data)
        if action in {"update", "delete"} and not target_id and section not in {"travel", "summary"}:
            errors.append(f"{change_id}: operacja {action} wymaga targetId.")
        if action == "create":
            missing = [field for field in SECTION_REQUIRED_FIELDS[section] if _is_empty(data.get(field))]
            if missing:
                warnings.append(f"{change_id}: brakuje zalecanych pól: {', '.join(missing)}.")
        before = _before_for_change(user_id, travel_id, change)
        if action in {"update", "delete"} and before is None:
            errors.append(f"{change_id}: wskazany rekord nie istnieje albo nie należy do użytkownika.")

    needs_travel = any(c.get("id") in accepted and _needs_travel(c) for c in changes)
    if needs_travel and not travel_id and not any(c.get("section") == "travel" and c.get("id") in accepted and str(c.get("action", "create")).lower() == "create" for c in changes):
        errors.append("Brak podróży docelowej lub zmiany tworzącej podróż.")
    unclaimed = [
        a.get("filename") for a in draft.get("attachments", [])
        if a.get("purpose") != "context" and str(a.get("id")) not in claimed_attachments
    ]
    if unclaimed:
        warnings.append("Pliki bez przypisania do zaakceptowanych zmian: " + ", ".join(filter(None, unclaimed)) + ".")
    return {"valid": not errors, "errors": errors, "warnings": warnings}


def apply_ai_draft(user_id: int, draft: dict, accepted_change_ids: list[str], apply_policy: str = "empty_only", is_admin: bool = False) -> dict:
    validation = validate_ai_draft(user_id, draft, accepted_change_ids, is_admin=is_admin)
    if not validation["valid"]:
        raise ValueError(t("Nie można zapisać zmian: {reasons}", reasons=" ".join(validation["errors"])))
    accepted = set(accepted_change_ids)
    changes = [c for c in draft.get("changes", []) if c.get("id") in accepted]
    travel_id = draft.get("travelId")
    applied = []

    if not travel_id and any(_needs_travel(c) for c in changes):
        travel_change = next((c for c in changes if c.get("section") == "travel"), None)
        if not travel_change:
            raise ValueError("No travel selected or proposed")
        travel_id = editor_service.create_travel(user_id, dict(travel_change.get("data") or {}))
        applied.append({"id": travel_change.get("id"), "section": "travel", "action": "create"})
        changes = [c for c in changes if c is not travel_change]

    for change in changes:
        section = change.get("section")
        action = (change.get("action") or "create").lower()
        extra = ai_app_sections.get(str(section))
        if extra:
            data = dict(change.get("data") or {})
            if action != "delete":
                data, _ = app_schema.normalize_record(str(section), data)
            extra.apply(ai_app_sections.Ctx(user_id, travel_id, is_admin), action, _target_id(change, data), data)
            applied.append({"id": change.get("id"), "section": section, "action": action})
            continue
        data = dict(change.get("data") or {}) if action == "delete" else _attach_to_data(user_id, travel_id, draft, change)
        if action != "delete":
            # the user may have edited values in the review form — canonicalise once more
            data, _ = app_schema.normalize_record(str(section or ""), data)
        item_id = _target_id(change, data)

        if section == "travel":
            if action == "delete":
                editor_service.delete_travel(user_id, travel_id)
            else:
                current = _get_travel_raw(user_id, travel_id) or {}
                payload = _merge_update(current, data, apply_policy)
                editor_service.update_travel(user_id, travel_id, payload)
        elif section == "summary":
            # Lives on the travel blob; save_summary merges section-by-section so
            # a partial AI draft never clears the sections it didn't write.
            travel_summary_service.save_summary(user_id, travel_id, data)
        elif section == "accommodation":
            if action == "delete":
                if not item_id:
                    raise ValueError("Missing targetId for accommodation delete")
                editor_service.delete_accommodation(user_id, travel_id, item_id)
            elif action == "update":
                if not item_id:
                    raise ValueError("Missing targetId for accommodation update")
                travel = _get_travel_raw(user_id, travel_id) or {}
                current = _get_embedded_record(travel, "accommodation", item_id) or {}
                editor_service.update_accommodation(user_id, travel_id, item_id, _merge_update(current, data, apply_policy))
            else:
                editor_service.add_accommodation(user_id, travel_id, data)
        elif section == "flight":
            if action == "delete":
                if not item_id:
                    raise ValueError("Missing targetId for flight delete")
                editor_service.delete_flight(user_id, item_id)
            elif action == "update":
                if not item_id:
                    raise ValueError("Missing targetId for flight update")
                current = _get_table_record_raw(user_id, "flights", item_id) or {}
                editor_service.update_flight(user_id, item_id, _merge_update(current, data, apply_policy))
                _upload_route_files_for_change(user_id, draft, change, "flight", item_id)
            else:
                new_id = editor_service.create_flight(user_id, travel_id, data)
                _upload_route_files_for_change(user_id, draft, change, "flight", new_id)
        elif section == "carTrip":
            if action == "delete":
                if not item_id:
                    raise ValueError("Missing targetId for carTrip delete")
                editor_service.delete_car_trip(user_id, item_id)
            elif action == "update":
                if not item_id:
                    raise ValueError("Missing targetId for carTrip update")
                current = _get_table_record_raw(user_id, "car_trips", item_id) or {}
                editor_service.update_car_trip(user_id, item_id, _merge_update(current, data, apply_policy))
                _upload_route_files_for_change(user_id, draft, change, "car_trip", item_id)
            else:
                new_id = editor_service.create_car_trip(user_id, travel_id, data)
                _upload_route_files_for_change(user_id, draft, change, "car_trip", new_id)
        elif section == "otherTransport":
            if action == "delete":
                if not item_id:
                    raise ValueError("Missing targetId for otherTransport delete")
                editor_service.delete_other_transport(user_id, item_id)
            elif action == "update":
                if not item_id:
                    raise ValueError("Missing targetId for otherTransport update")
                current = _get_table_record_raw(user_id, "other_transports", item_id) or {}
                editor_service.update_other_transport(user_id, item_id, _merge_update(current, data, apply_policy))
                _upload_route_files_for_change(user_id, draft, change, "other_transport", item_id)
            else:
                new_id = editor_service.create_other_transport(user_id, travel_id, data)
                _upload_route_files_for_change(user_id, draft, change, "other_transport", new_id)
        elif section == "timeline":
            data["kind"] = "activity"
            if action == "delete":
                if not item_id:
                    raise ValueError("Missing targetId for timeline delete")
                editor_service.delete_expense_item(user_id, item_id)
            elif action == "update":
                if not item_id:
                    raise ValueError("Missing targetId for timeline update")
                current = _get_table_record_raw(user_id, "expenses", item_id) or {}
                editor_service.update_expense_item(user_id, item_id, _merge_update(current, data, apply_policy))
            else:
                editor_service.create_expense_item(user_id, travel_id, data)
        elif section == "souvenir":
            data["kind"] = "purchase"
            if action == "delete":
                if not item_id:
                    raise ValueError("Missing targetId for souvenir delete")
                editor_service.delete_expense_item(user_id, item_id)
            elif action == "update":
                if not item_id:
                    raise ValueError("Missing targetId for souvenir update")
                current = _get_table_record_raw(user_id, "expenses", item_id) or {}
                editor_service.update_expense_item(user_id, item_id, _merge_update(current, data, apply_policy))
            else:
                editor_service.create_expense_item(user_id, travel_id, data)
        elif section == "photo":
            if action == "delete":
                if not item_id:
                    raise ValueError("Missing targetId for photo delete")
                editor_service.delete_photo(user_id, item_id)
            elif action == "update":
                if not item_id:
                    raise ValueError("Missing targetId for photo update")
                current = editor_service.get_photo(user_id, item_id) or {}
                editor_service.update_photo(user_id, item_id, _merge_update(current, data, apply_policy))
            else:
                attachment_ids = change.get("attachmentIds") or []
                for aid in attachment_ids:
                    attachment = _load_temp_attachment(user_id, draft, aid)
                    if not attachment or not str(attachment.get("mimeType", "")).startswith("image/"):
                        continue
                    url = _store_attachment(user_id, travel_id, attachment, "photos")
                    editor_service.create_photo(user_id, travel_id, {
                        "travelId": travel_id,
                        "url": url,
                        **data,
                    })
        else:
            raise ValueError(f"Nieobsługiwana sekcja AI: {section}")
        applied.append({"id": change.get("id"), "section": section, "action": action})

    session_id = draft.get("sessionId")
    if session_id:
        tmp = settings.data_path / "assets" / "ai_uploads" / "tmp" / str(user_id) / Path(session_id).name
        shutil.rmtree(tmp, ignore_errors=True)
    return {"ok": True, "travelId": travel_id, "applied": applied}
