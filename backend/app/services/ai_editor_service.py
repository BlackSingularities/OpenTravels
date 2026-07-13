import json
import math
import mimetypes
import shutil
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Optional
from urllib import error, parse, request
from zoneinfo import ZoneInfo

from ..config import settings
from ..database import db
from . import editor_service
from .data_service import get_airports, get_data_service
from .user_service import get_ai_settings


OPENROUTER_API = "https://openrouter.ai/api/v1"
MAX_AI_FILE_BYTES = 100 * 1024 * 1024
AI_IMAGE_RESIZE_THRESHOLD = 5 * 1024 * 1024  # 5 MB
AI_IMAGE_MAX_PX = 2048
_TIMEZONE_CACHE: dict[tuple[float, float], Optional[str]] = {}


def _json_request(url: str, api_key: Optional[str] = None, payload: Optional[dict] = None, method: str = "GET") -> dict:
    headers = {
        "Content-Type": "application/json",
        "X-OpenRouter-Title": "Travels 2.0 AI Editor",
    }
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = request.Request(url, data=data, headers=headers, method=method)
    try:
        with request.urlopen(req, timeout=90) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"OpenRouter error {exc.code}: {detail}") from exc


def _is_gpx(filename: str) -> bool:
    return Path(filename).suffix.lower() == ".gpx"


def _file_to_content_part(filename: str, mime_type: str, content: bytes) -> dict:
    import base64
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


def _setting_float(value: Any, default: float) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def get_openrouter_config(mask_secret: bool = True) -> dict:
    cfg = get_ai_settings(mask_secret=mask_secret)
    return {
        "apiKeyConfigured": bool(cfg.get("ai_openrouter_api_key") and cfg.get("ai_openrouter_api_key") != "***"),
        "model": cfg.get("ai_openrouter_model") or "",
        "temperature": _setting_float(cfg.get("ai_openrouter_temperature"), 0.2),
    }


def list_openrouter_models() -> list[dict]:
    cfg = get_ai_settings(mask_secret=False)
    data = _json_request(f"{OPENROUTER_API}/models", cfg.get("ai_openrouter_api_key") or None)
    models = []
    for item in data.get("data", []):
        model_id = item.get("id")
        if not model_id:
            continue
        models.append({
            "id": model_id,
            "name": item.get("name") or model_id,
            "contextLength": item.get("context_length"),
            "inputModalities": item.get("architecture", {}).get("input_modalities", []),
            "outputModalities": item.get("architecture", {}).get("output_modalities", []),
        })
    models.sort(key=lambda m: m["id"])
    return models


def _safe_temp_path(user_id: int, session_id: str, filename: str) -> Path:
    suffix = Path(filename).suffix[:16]
    safe_name = f"{uuid.uuid4().hex[:12]}{suffix}"
    base = settings.data_path / "assets" / "ai_uploads" / "tmp" / str(user_id) / session_id
    base.mkdir(parents=True, exist_ok=True)
    return base / safe_name


def _read_context(user_id: int, travel_id: Optional[str], mode: str) -> dict:
    ds = get_data_service(user_id)
    travels = ds.travels
    travel = ds.get_travel_by_id(travel_id) if travel_id else None
    selected_transport = {}
    selected_souvenirs = []
    selected_photos = []
    if travel_id:
        selected_transport = {
            "flights": ds.get_flights_by_travel_id(travel_id),
            "carTrips": ds.get_car_trips_by_travel_id(travel_id),
            "other": ds.get_other_transports_by_travel_id(travel_id),
        }
        selected_souvenirs = ds.get_souvenirs_by_travel_id(travel_id)
        selected_photos = ds.get_photos_by_travel_id(travel_id)
    return {
        "mode": mode,
        "currentTravel": travel,
        "currentTransport": selected_transport,
        "currentSouvenirs": selected_souvenirs,
        "currentPhotos": selected_photos,
        "knownTravels": [
            {
                "id": t.get("id"),
                "name": t.get("name"),
                "startDate": t.get("startDate"),
                "endDate": t.get("endDate"),
                "countries": t.get("countries", []),
                "cities": t.get("odwiedzone_miasta", []),
            }
            for t in travels
        ],
    }


def _schema_instruction(mode: str, apply_policy: str) -> str:
    return f"""
You are an AI travel editor for Travels 2.0. Return only valid JSON.
The user can create a new trip, edit an existing trip, or use auto mode to classify selected files.
Use Polish labels in titles and summaries, but keep object keys exactly as requested.

Mode: {mode}
Default edit policy: {apply_policy}. If it is empty_only, propose filling missing fields first and avoid destructive replacements.

Return this exact JSON shape:
{{
  "travelId": "existing travel id if known or null",
  "summary": "short human summary",
  "confidence": 0.0,
  "changes": [
    {{
      "id": "stable short id",
      "enabled": true,
      "section": "travel|accommodation|flight|carTrip|otherTransport|timeline|souvenir|photo",
      "action": "create|update|delete",
      "targetId": "existing object id for update/delete, otherwise null",
      "title": "preview title",
      "reason": "why this change is proposed",
      "attachmentIds": ["ids of uploaded attachments used by this change"],
      "data": {{}}
    }}
  ],
  "warnings": []
}}

Use these data contracts (include only relevant fields, omit nulls):

Markdown text:
- All user-facing long text fields may contain Markdown: description, notes, reason, summary.
- Preserve intentional line breaks. Use paragraphs, bullet lists, numbered lists, headings, bold text and links when they improve readability.
- When asked to regenerate Markdown, rewrite only the relevant long text fields and keep facts, dates, prices, coordinates and IDs unchanged.

travel: name, description, startDate(YYYY-MM-DD), endDate(YYYY-MM-DD), countries[], participants[], tags[], odwiedzone_miasta[{{kraj, miasto, daty[]}}].

accommodation: name, city, address, timezone, coordinates([lat,lon] string "lat,lon"), checkIn(YYYY-MM-DD), checkOut(YYYY-MM-DD), price(number), currency, beds(number), floor(number), checkInType(string), usługodawca(provider name), offerlink(URL), wifi(bool), kitchen(bool), airConditioning(bool), washingMachine(bool), elevator(bool), balcony(bool), photos([]).

flight: from{{city,airport,country,timezone(IANA name),coordinates([lat,lon])}}, to{{city,airport,country,timezone(IANA name),coordinates([lat,lon])}}, departureTime(ISO local airport time), arrivalTime(ISO local airport time), duration(minutes number), distance(km number), flightNumber, airline, aircraft, seatNumber, class, price(number), currency, notes, ticketUrls([]).
For every flight always provide both airport IATA codes, coordinates, IANA timezones, duration and distance. Treat these as required technical fields even when the user did not mention them.

carTrip: from(city name), to(city name), date(YYYY-MM-DD), departureTime(HH:MM), arrivalDate(YYYY-MM-DD only if different day), arrivalTime(HH:MM), vehicle(car model e.g. "VW Golf"), owner(driver/owner e.g. "Adam"), fromCoordinates([lat,lon]), toCoordinates([lat,lon]), distance(km number), tripCost(optional total trip cost number), tripCurrency(currency code), fuelCost(optional fuel cost number), fuelCurrency(currency code), notes, ticketUrls([]).
GPX for carTrip: extract ONLY distance. Do NOT use GPX timestamps — they are unreliable for car trips. Fill times only from tickets/plans.

otherTransport: type(train|bus|ferry|metro|tramwaj|taxi|tuk-tuk|scooter|bicycle|walk|inne), from, to, fromCoordinates([lat,lon]), toCoordinates([lat,lon]), timezone, departureTime(ISO), arrivalTime(ISO), duration(minutes number), distance(km number), operator, price(number), currency, notes, ticketUrls([]).

timeline(activity): date(YYYY-MM-DD), time(HH:MM), name, description, location, address, coordinates("lat,lon"), category(atrakcje|jedzenie|zakupy|natura|nocleg|rozrywka|sport|inne), subcategory, price(number), currency, paymentMethod(karta|gotówka), notes, photos([]), linkedTransports([{{id, type(flight|car_trip|other), label}}]) — an activity may link multiple transports, sharedCost(bool).

purchase (use internal section="souvenir"): name, type(Wiza|Magnes|Koszulka|Brelok|Pocztówka|Alkohol|Sztuka|Biżuteria|Jedzenie|Inne), country, location, coordinates("lat,lon"), date(YYYY-MM-DD), price(number), currency, shop, recipient, description, notes, tags([]), imagePath. Classify visas and electronic travel authorizations such as eTA and ESTA as type="Wiza".

photo: description, date(YYYY-MM-DD), time(HH:MM), location, coordinates("lat,lon"), tags([]), camera, lens, focalLength, aperture, shutterSpeed, iso(number), people([]), imagePath.

Attachment handling — for each attachment set attachmentIds on the correct change:
- flight / carTrip / otherTransport: tickets, boarding passes, PDFs → saved to ticketUrls[]; set attachmentIds on the transport change.
- accommodation: photos → saved to photos[]; set attachmentIds on the accommodation change.
- timeline (activity): photos → saved to photos[]; set attachmentIds on the timeline change.
- purchase (internal section="souvenir"): first image → saved as imagePath; set attachmentIds on the purchase change.
- photo: each image → creates a separate photo record automatically; set attachmentIds on a photo change (one per image or one for all if metadata is shared).
A single attachment can appear in attachmentIds of multiple changes if it serves multiple purposes (e.g. a boarding pass creates a flight AND appears as a timeline event photo).
User purpose hints tell you the intended section — use them to guide assignment even if file content is ambiguous.

For edit mode:
- Use update when changing an existing object; include targetId from the database context.
- Use delete when removing an existing object; include targetId from the database context.
- Do not recreate an existing object when a matching id exists — use update instead.
- For update data, include only changed fields.

If auto mode is used, choose the most likely travelId from knownTravels based on dates, countries, or names mentioned.
Dates must be ISO YYYY-MM-DD. Date-times as ISO strings (YYYY-MM-DDTHH:MM or YYYY-MM-DD HH:MM).
"""


def _extract_json(text: str) -> dict:
    raw = (text or "").strip()
    if raw.startswith("```"):
        raw = raw.strip("`")
        if raw.lower().startswith("json"):
            raw = raw[4:].strip()
    start = raw.find("{")
    end = raw.rfind("}")
    if start >= 0 and end > start:
        raw = raw[start:end + 1]
    return json.loads(raw)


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
        req = request.Request(f"https://api.open-meteo.com/v1/forecast?{params}", headers={"User-Agent": "Travels2.0/1.0"})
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


def _before_for_change(user_id: int, travel_id: Optional[str], change: dict) -> Optional[dict]:
    if str(change.get("action", "create")).lower() not in {"update", "delete"}:
        return None
    section = change.get("section")
    data = dict(change.get("data") or {})
    target_id = _target_id(change, data)
    if section == "travel" and travel_id:
        return _get_travel_raw(user_id, travel_id)
    table = {
        "flight": "flights",
        "carTrip": "car_trips",
        "otherTransport": "other_transports",
        "souvenir": "souvenirs",
        "photo": "photos",
    }.get(section)
    if table and target_id:
        return _get_table_record_raw(user_id, table, target_id)
    if section in {"accommodation", "timeline"} and travel_id and target_id:
        travel = _get_travel_raw(user_id, travel_id) or {}
        return _get_embedded_record(travel, section, target_id)
    return None


async def create_ai_draft(user_id: int, mode: str, travel_id: Optional[str], prompt: str, apply_policy: str, files: list, purposes: Optional[list] = None) -> dict:
    cfg = get_ai_settings(mask_secret=False)
    api_key = cfg.get("ai_openrouter_api_key")
    model = cfg.get("ai_openrouter_model")
    if not api_key or not model:
        raise ValueError("AI settings are not configured")

    session_id = uuid.uuid4().hex[:16]
    attachments = []
    content_parts: list[dict] = [{
        "type": "text",
        "text": (
            _schema_instruction(mode, apply_policy)
            + "\n\nDatabase context:\n"
            + json.dumps(_read_context(user_id, travel_id, mode), ensure_ascii=False)
            + "\n\nUser prompt:\n"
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
        "temperature": _setting_float(cfg.get("ai_openrouter_temperature"), 0.2),
        # Without an explicit cap OpenRouter reserves the model's full output
        # allowance (64k for some models) when checking available credits.
        "max_tokens": 16000,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": "You produce strict JSON travel-editor drafts."},
            {"role": "user", "content": content_parts},
        ],
        "plugins": [{"id": "file-parser", "pdf": {"engine": "mistral-ocr"}}],
    }
    response = _json_request(f"{OPENROUTER_API}/chat/completions", api_key, payload, "POST")
    message = response.get("choices", [{}])[0].get("message", {}).get("content", "{}")
    draft = _extract_json(message)
    draft.setdefault("travelId", travel_id)
    draft.setdefault("summary", "")
    draft.setdefault("confidence", 0)
    draft.setdefault("changes", [])
    draft.setdefault("warnings", [])
    for change in draft["changes"]:
        before = _before_for_change(user_id, draft.get("travelId"), change)
        if before:
            change["before"] = before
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
    return draft


def _load_temp_attachment(user_id: int, draft: dict, attachment_id: str) -> Optional[dict]:
    manifest_items = draft.get("attachments", [])
    session_id = draft.get("sessionId")
    if session_id:
        manifest_path = settings.data_path / "assets" / "ai_uploads" / "tmp" / str(user_id) / session_id / "manifest.json"
        try:
            manifest_items = json.loads(manifest_path.read_text(encoding="utf-8"))
        except Exception:
            pass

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

    if section in ("flight", "carTrip", "otherTransport") and attachments:
        ticket_atts = [a for a in attachments if not a.get("isGpx") and not _is_gpx(a.get("filename", ""))]
        if ticket_atts:
            urls = [_store_attachment(user_id, travel_id, a, "tickets") for a in ticket_atts]
            data["ticketUrls"] = [*(data.get("ticketUrls") or []), *urls]
    elif section == "accommodation" and attachments:
        urls = [_store_attachment(user_id, travel_id, a, "accommodation") for a in attachments if str(a.get("mimeType", "")).startswith("image/")]
        if urls:
            data["photos"] = [*(data.get("photos") or []), *urls]
    elif section == "timeline" and attachments:
        urls = [_store_attachment(user_id, travel_id, a, "timeline") for a in attachments]
        data["photos"] = [*(data.get("photos") or []), *urls]
    elif section == "souvenir" and attachments:
        first_image = next((a for a in attachments if str(a.get("mimeType", "")).startswith("image/")), None)
        if first_image:
            data["imagePath"] = _store_attachment(user_id, travel_id, first_image, "souvenirs")
    return data


def _upload_gpx_for_change(user_id: int, draft: dict, change: dict, transport_type: str, item_id: str) -> None:
    """Upload GPX attachments to a newly created transport record."""
    all_meta = draft.get("attachments") or []
    gpx_ids = {a["id"] for a in all_meta if a.get("isGpx") or _is_gpx(a.get("filename", ""))}
    change_ids = set(change.get("attachmentIds") or [])
    # Upload GPX files referenced by this change OR any gpx-purpose files (there's usually only one)
    for aid in (change_ids | gpx_ids):
        att = _load_temp_attachment(user_id, draft, aid)
        if att and (_is_gpx(att.get("filename", "")) or att.get("isGpx")):
            try:
                editor_service.upload_gpx(user_id, transport_type, item_id, att["bytes"], att["filename"])
            except Exception:
                pass


def apply_ai_draft(user_id: int, draft: dict, accepted_change_ids: list[str], apply_policy: str = "empty_only") -> dict:
    accepted = set(accepted_change_ids)
    changes = [c for c in draft.get("changes", []) if c.get("id") in accepted]
    travel_id = draft.get("travelId")
    applied = []

    if not travel_id:
        travel_change = next((c for c in changes if c.get("section") == "travel"), None)
        if not travel_change:
            raise ValueError("No travel selected or proposed")
        travel_id = editor_service.create_travel(user_id, dict(travel_change.get("data") or {}))
        applied.append({"id": travel_change.get("id"), "section": "travel", "action": "create"})
        changes = [c for c in changes if c is not travel_change]

    for change in changes:
        section = change.get("section")
        action = (change.get("action") or "create").lower()
        data = dict(change.get("data") or {}) if action == "delete" else _attach_to_data(user_id, travel_id, draft, change)
        item_id = _target_id(change, data)

        if section == "travel":
            if action == "delete":
                editor_service.delete_travel(user_id, travel_id)
            else:
                current = _get_travel_raw(user_id, travel_id) or {}
                payload = _merge_update(current, data, apply_policy)
                editor_service.update_travel(user_id, travel_id, payload)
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
            else:
                new_id = editor_service.create_flight(user_id, travel_id, data)
                _upload_gpx_for_change(user_id, draft, change, "flight", new_id)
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
            else:
                new_id = editor_service.create_car_trip(user_id, travel_id, data)
                _upload_gpx_for_change(user_id, draft, change, "car_trip", new_id)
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
            else:
                new_id = editor_service.create_other_transport(user_id, travel_id, data)
                _upload_gpx_for_change(user_id, draft, change, "other_transport", new_id)
        elif section == "timeline":
            data["type"] = data.get("type") or "activity"
            if action == "delete":
                if not item_id:
                    raise ValueError("Missing targetId for timeline delete")
                editor_service.delete_timeline_event(user_id, travel_id, item_id)
            elif action == "update":
                if not item_id:
                    raise ValueError("Missing targetId for timeline update")
                travel = _get_travel_raw(user_id, travel_id) or {}
                current = _get_embedded_record(travel, "timeline", item_id) or {}
                editor_service.update_timeline_event(user_id, travel_id, item_id, _merge_update(current, data, apply_policy))
            else:
                editor_service.add_timeline_event(user_id, travel_id, data)
        elif section == "souvenir":
            if action == "delete":
                if not item_id:
                    raise ValueError("Missing targetId for souvenir delete")
                editor_service.delete_souvenir(user_id, item_id)
            elif action == "update":
                if not item_id:
                    raise ValueError("Missing targetId for souvenir update")
                current = _get_table_record_raw(user_id, "souvenirs", item_id) or {}
                editor_service.update_souvenir(user_id, item_id, _merge_update(current, data, apply_policy))
            else:
                editor_service.create_souvenir(user_id, travel_id, data)
        elif section == "photo":
            if action == "delete":
                if not item_id:
                    raise ValueError("Missing targetId for photo delete")
                photo = editor_service.get_photo(user_id, item_id)
                if photo:
                    url = photo.get("url") or photo.get("imagePath")
                    if url:
                        editor_service.delete_image(url)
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
            continue
        applied.append({"id": change.get("id"), "section": section, "action": action})

    session_id = draft.get("sessionId")
    if session_id:
        tmp = settings.data_path / "assets" / "ai_uploads" / "tmp" / str(user_id) / session_id
        shutil.rmtree(tmp, ignore_errors=True)
    return {"ok": True, "travelId": travel_id, "applied": applied}
