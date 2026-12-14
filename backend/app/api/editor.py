import json
from typing import Any, Dict, Optional

from fastapi import APIRouter, Body, Depends, File, Form, HTTPException, Request, UploadFile
from slowapi import Limiter
from slowapi.util import get_remote_address

from ..dependencies import get_current_user, get_admin_user
from ..services import library_service
from ..services.user_service import User, get_effective_user_id
from ..services import editor_service as svc
from ..services import travel_summary_service as summary_svc
from ..services import travel_plan_service as plan_svc
from ..services import plan_view_service as view_svc
from ..services.media_security import strip_media_signature

router = APIRouter(prefix="/api/editor", tags=["editor"])
# Summary generation fans out to OpenRouter (one call per city) — cap it.
limiter = Limiter(key_func=get_remote_address)

_MAX_IMAGE_SIZE = 30 * 1024 * 1024  # 30 MB
_MAX_MODEL_SIZE = 50 * 1024 * 1024  # 50 MB
_MAX_DOCUMENT_SIZE = 30 * 1024 * 1024  # 30 MB
_MAX_VIDEO_SIZE = 100 * 1024 * 1024  # 100 MB
_ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif", "image/avif"}
_ALLOWED_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic", ".heif", ".avif"}
_ALLOWED_VIDEO_TYPES = {"video/mp4", "video/webm", "video/quicktime", "video/x-m4v"}
# Documents (receipts, tickets, PDFs) attachable to activities / expenses / transport.
_ALLOWED_DOCUMENT_TYPES = _ALLOWED_IMAGE_TYPES | {
    "application/pdf",
    "application/octet-stream",  # some browsers send this for .pdf
    "text/plain",
}
_ALLOWED_DOCUMENT_EXTS = _ALLOWED_IMAGE_EXTS | {".pdf", ".txt"}


def _check_image(file: UploadFile, data: bytes) -> None:
    import os

    if len(data) > _MAX_IMAGE_SIZE:
        raise HTTPException(413, f"Plik za duży (max {_MAX_IMAGE_SIZE // 1024 // 1024} MB)")
    content_type = (file.content_type or "").split(";")[0].strip().lower()
    ext = os.path.splitext(file.filename or "")[1].lower()
    # Windows leaves HEIC/HEIF unregistered, so several browsers send a generic
    # "application/octet-stream" (or nothing at all) instead of image/heic — fall
    # back to the extension rather than rejecting a real photo outright.
    if content_type and content_type not in _ALLOWED_IMAGE_TYPES and ext not in _ALLOWED_IMAGE_EXTS:
        raise HTTPException(415, f"Niedozwolony typ pliku: {content_type}")


def _check_video(file: UploadFile, data: bytes) -> None:
    if len(data) > _MAX_VIDEO_SIZE:
        raise HTTPException(413, f"Plik za duży (max {_MAX_VIDEO_SIZE // 1024 // 1024} MB)")
    content_type = (file.content_type or "").split(";")[0].strip().lower()
    if content_type and content_type not in _ALLOWED_VIDEO_TYPES:
        raise HTTPException(415, f"Niedozwolony typ pliku: {content_type}")


def _check_document(file: UploadFile, data: bytes) -> None:
    import os

    if len(data) > _MAX_DOCUMENT_SIZE:
        raise HTTPException(413, f"Plik za duży (max {_MAX_DOCUMENT_SIZE // 1024 // 1024} MB)")
    content_type = (file.content_type or "").split(";")[0].strip().lower()
    ext = os.path.splitext(file.filename or "")[1].lower()
    if content_type and content_type not in _ALLOWED_DOCUMENT_TYPES and ext not in _ALLOWED_DOCUMENT_EXTS:
        raise HTTPException(415, f"Niedozwolony typ pliku: {content_type or ext or 'nieznany'}")


# ---------------------------------------------------------------------------
# Travels
# ---------------------------------------------------------------------------

@router.post("/travels")
async def create_travel(
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    uid = get_effective_user_id(current_user.id)
    new_id = svc.create_travel(uid, body)
    library_service.rematch_quietly(uid)  # NAS frames follow the travel's dates
    return {"id": new_id, "ok": True}


@router.put("/travels/{travel_id}")
async def update_travel(
    travel_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    uid = get_effective_user_id(current_user.id)
    ok = svc.update_travel(uid, travel_id, body)
    if not ok:
        raise HTTPException(404, "Travel not found")
    library_service.rematch_quietly(uid)
    return {"ok": True}


_PLAN_DAY_KEYS = ("id", "date", "time", "place", "description")
_PLAN_CELL_STR = ("v", "bg", "fg", "href", "img")
_PLAN_VIEW_BOOL = ("headerRow", "headerCol", "colors", "merge", "transpose", "wrap")
_PLAN_MAX_BYTES = 6_000_000


def _clean_plan_sheet(raw: Any) -> Dict[str, Any]:
    """Validate one pasted sheet; raises ValueError on anything malformed."""
    if not isinstance(raw, dict):
        raise ValueError("sheet")
    kind = raw.get("kind")
    if kind not in ("table", "text"):
        raise ValueError("kind")
    sheet: Dict[str, Any] = {"id": str(raw.get("id", ""))[:80], "title": str(raw.get("title", ""))[:200], "kind": kind}
    for key in ("source", "createdAt", "updatedAt"):
        if isinstance(raw.get(key), str):
            sheet[key] = raw[key][:40]
    view = raw.get("view") if isinstance(raw.get("view"), dict) else {}
    sheet["view"] = {key: bool(view.get(key, key in ("headerRow", "wrap"))) for key in _PLAN_VIEW_BOOL}
    sheet["view"]["density"] = view.get("density") if view.get("density") in ("compact", "normal", "roomy") else "normal"
    if kind == "text":
        if not isinstance(raw.get("text", ""), str):
            raise ValueError("text")
        sheet["text"] = raw.get("text", "")
        return sheet
    rows = raw.get("cells", [])
    if not isinstance(rows, list) or len(rows) > 2000:
        raise ValueError("rows")
    cells = []
    for row in rows:
        if not isinstance(row, list) or len(row) > 500:
            raise ValueError("row")
        out_row = []
        for cell in row:
            if not isinstance(cell, dict) or not isinstance(cell.get("v", ""), str):
                raise ValueError("cell")
            out: Dict[str, Any] = {"v": cell.get("v", "")}
            for key in _PLAN_CELL_STR[1:]:
                if isinstance(cell.get(key), str) and cell[key]:
                    out[key] = cell[key]
            if out.get("href") and not out["href"].startswith(("http://", "https://")):
                out.pop("href")
            if out.get("img") and not out["img"].startswith(("http://", "https://", "data:image/")):
                out.pop("img")
            for key in ("cs", "rs"):
                if isinstance(cell.get(key), int) and 1 < cell[key] <= 2000:
                    out[key] = cell[key]
            if cell.get("x"):
                out["x"] = 1
            for key in ("b", "i", "u", "s"):
                if cell.get(key) is True:
                    out[key] = True
            if cell.get("a") in ("c", "r"):
                out["a"] = cell["a"]
            if cell.get("fs") in ("sm", "lg"):
                out["fs"] = cell["fs"]
            out_row.append(out)
        cells.append(out_row)
    sheet["cells"] = cells
    return sheet


@router.put("/travels/{travel_id}/plan")
async def update_travel_plan(
    travel_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    if "blocks" in body:
        try:
            blocks = plan_svc.clean_blocks(body.get("blocks"), _clean_plan_sheet)
        except ValueError:
            raise HTTPException(422, "Nieprawidłowy format dokumentu planu")
        plan_doc: Dict[str, Any] = {"version": 2, "blocks": blocks, **plan_svc.legacy_fields(blocks)}
        if len(json.dumps(plan_doc)) > _PLAN_MAX_BYTES:
            raise HTTPException(413, "Plan jest za duży — usuń obrazy z wklejonych tabel albo podziel plan.")
        if not svc.save_travel_plan(get_effective_user_id(current_user.id), travel_id, plan_doc):
            raise HTTPException(404, "Travel not found")
        return {"ok": True}
    rows = body.get("days", [])
    if not isinstance(rows, list) or len(rows) > 1000 or any(
        not isinstance(row, dict) or any(not isinstance(row.get(key, ""), str) for key in _PLAN_DAY_KEYS)
        for row in rows
    ) or not isinstance(body.get("notes", ""), str):
        raise HTTPException(422, "Nieprawidłowy format planu")
    plan: Dict[str, Any] = {"days": [{key: row.get(key, "") for key in _PLAN_DAY_KEYS} for row in rows], "notes": body.get("notes", "")}
    if "sheets" in body:
        sheets = body.get("sheets")
        if not isinstance(sheets, list) or len(sheets) > 60:
            raise HTTPException(422, "Nieprawidłowy format wklejonych planów")
        try:
            plan["sheets"] = [_clean_plan_sheet(sheet) for sheet in sheets]
        except ValueError:
            raise HTTPException(422, "Nieprawidłowy format wklejonych planów")
    if len(json.dumps(plan)) > _PLAN_MAX_BYTES:
        raise HTTPException(413, "Plan jest za duży — usuń obrazy z wklejonych tabel albo podziel plan.")
    if not svc.save_travel_plan(get_effective_user_id(current_user.id), travel_id, plan):
        raise HTTPException(404, "Travel not found")
    return {"ok": True}


@router.post("/travels/{travel_id}/plan/ai/{kind}")
@limiter.limit("12/minute")
def generate_plan_block(
    request: Request,
    travel_id: str,
    kind: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    """Build a day schedule or a trip map from text with AI and return it **without saving**."""
    if kind not in ("days", "map"):
        raise HTTPException(404, "Nieznany rodzaj bloku")
    text = body.get("text") if isinstance(body.get("text"), str) else ""
    blocks = body.get("blocks") if isinstance(body.get("blocks"), list) else None
    if blocks is not None:
        try:
            blocks = plan_svc.clean_blocks(blocks, _clean_plan_sheet)
        except ValueError:
            blocks = None
    gen = plan_svc.generate_days if kind == "days" else plan_svc.generate_map
    try:
        return gen(get_effective_user_id(current_user.id), travel_id, text, blocks)
    except LookupError:
        raise HTTPException(404, "Travel not found")
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    except RuntimeError as exc:
        raise HTTPException(502, str(exc))


# ── plan visualisation (planView) ───────────────────────────────────────────

@router.put("/travels/{travel_id}/plan-view")
def update_plan_view(travel_id: str, body: Dict[str, Any] = Body(default={}), current_user: User = Depends(get_current_user)):
    """Save the whole visualisation (party, ticked bookings, edited items)."""
    try:
        return view_svc.save_view(get_effective_user_id(current_user.id), travel_id, body)
    except LookupError:
        raise HTTPException(404, "Travel not found")
    except ValueError:
        raise HTTPException(422, "Nieprawidłowy format planu")


@router.post("/travels/{travel_id}/plan-view/generate")
@limiter.limit("6/minute")
def generate_plan_view(request: Request, travel_id: str, body: Dict[str, Any] = Body(default={}),
                       current_user: User = Depends(get_current_user)):
    """Regenerate the plan (scope all | frame | day:RRRR-MM-DD) with AI and save it; the previous version is kept for undo."""
    scope = body.get("scope") if isinstance(body.get("scope"), str) else "all"
    try:
        return view_svc.generate(get_effective_user_id(current_user.id), travel_id, scope)
    except LookupError:
        raise HTTPException(404, "Travel not found")
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    except RuntimeError as exc:
        raise HTTPException(502, str(exc))


@router.post("/travels/{travel_id}/plan-view/undo")
def undo_plan_view(travel_id: str, current_user: User = Depends(get_current_user)):
    view = view_svc.restore_previous(get_effective_user_id(current_user.id), travel_id)
    if view is None:
        raise HTTPException(404, "Brak wcześniejszej wersji planu")
    return view


@router.post("/travels/{travel_id}/plan-view/items/{item_id}/execute")
def execute_plan_item(travel_id: str, item_id: str, body: Dict[str, Any] = Body(default={}),
                      current_user: User = Depends(get_current_user)):
    """Move a plan item into the trip's data. ``dryRun`` returns the record it would create."""
    override = body.get("record") if isinstance(body.get("record"), dict) else None
    try:
        return view_svc.execute_item(get_effective_user_id(current_user.id), travel_id, item_id, override, body.get("dryRun") is True)
    except LookupError:
        raise HTTPException(404, "Nie ma takiego punktu planu")
    except ValueError:
        raise HTTPException(422, "Nieprawidłowe dane")


@router.post("/travels/{travel_id}/plan-view/items/{item_id}/status")
def set_plan_item_status(travel_id: str, item_id: str, body: Dict[str, Any] = Body(default={}),
                         current_user: User = Depends(get_current_user)):
    try:
        return view_svc.set_item_status(get_effective_user_id(current_user.id), travel_id, item_id, str(body.get("status") or ""))
    except LookupError:
        raise HTTPException(404, "Nie ma takiego punktu planu")
    except ValueError:
        raise HTTPException(422, "Nieznany status")


@router.put("/travels/{travel_id}/summary")
async def update_travel_summary(
    travel_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    """Save the "Podsumowanie" blob. Sections merge shallowly so a list entry can
    actually be deleted; `update_travel` preserves the key across metadata saves."""
    ok = summary_svc.save_summary(get_effective_user_id(current_user.id), travel_id, body)
    if not ok:
        raise HTTPException(404, "Travel not found")
    return {"ok": True}


@router.post("/travels/{travel_id}/summary/generate")
@limiter.limit("10/minute")
async def generate_travel_summary(
    request: Request,
    travel_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    """Generate a summary (or one section) and return it **without saving**, so a
    bad generation can never overwrite hand-written text."""
    scope = str(body.get("scope") or "all")
    if scope not in summary_svc.SUMMARY_SCOPES:
        raise HTTPException(400, f"Nieznany zakres: {scope}")
    try:
        return summary_svc.generate_summary(
            get_effective_user_id(current_user.id),
            travel_id,
            scope,
            city=body.get("city") or None,
        )
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    except RuntimeError as exc:
        raise HTTPException(502, str(exc))


@router.delete("/travels/{travel_id}")
async def delete_travel(
    travel_id: str,
    current_user: User = Depends(get_current_user),
):
    uid = get_effective_user_id(current_user.id)
    ok = svc.delete_travel(uid, travel_id)
    if not ok:
        raise HTTPException(404, "Travel not found")
    library_service.rematch_quietly(uid)
    return {"ok": True}


# ---------------------------------------------------------------------------
# Flights
# ---------------------------------------------------------------------------

@router.post("/travels/{travel_id}/flights")
async def create_flight(
    travel_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    new_id = svc.create_flight(get_effective_user_id(current_user.id), travel_id, body)
    return {"id": new_id, "ok": True}


@router.put("/flights/{flight_id}")
async def update_flight(
    flight_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    ok = svc.update_flight(get_effective_user_id(current_user.id), flight_id, body)
    if not ok:
        raise HTTPException(404, "Flight not found")
    return {"ok": True}


@router.delete("/flights/{flight_id}")
async def delete_flight(
    flight_id: str,
    current_user: User = Depends(get_current_user),
):
    ok = svc.delete_flight(get_effective_user_id(current_user.id), flight_id)
    if not ok:
        raise HTTPException(404, "Flight not found")
    return {"ok": True}


# ---------------------------------------------------------------------------
# Car trips
# ---------------------------------------------------------------------------

@router.post("/travels/{travel_id}/car-trips")
async def create_car_trip(
    travel_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    new_id = svc.create_car_trip(get_effective_user_id(current_user.id), travel_id, body)
    return {"id": new_id, "ok": True}


@router.put("/car-trips/{trip_id}")
async def update_car_trip(
    trip_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    ok = svc.update_car_trip(get_effective_user_id(current_user.id), trip_id, body)
    if not ok:
        raise HTTPException(404, "Car trip not found")
    return {"ok": True}


@router.delete("/car-trips/{trip_id}")
async def delete_car_trip(
    trip_id: str,
    current_user: User = Depends(get_current_user),
):
    ok = svc.delete_car_trip(get_effective_user_id(current_user.id), trip_id)
    if not ok:
        raise HTTPException(404, "Car trip not found")
    return {"ok": True}


# ---------------------------------------------------------------------------
# Other transports
# ---------------------------------------------------------------------------

@router.post("/travels/{travel_id}/other-transports")
async def create_other_transport(
    travel_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    new_id = svc.create_other_transport(get_effective_user_id(current_user.id), travel_id, body)
    return {"id": new_id, "ok": True}


@router.put("/other-transports/{transport_id}")
async def update_other_transport(
    transport_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    ok = svc.update_other_transport(get_effective_user_id(current_user.id), transport_id, body)
    if not ok:
        raise HTTPException(404, "Transport not found")
    return {"ok": True}


@router.delete("/other-transports/{transport_id}")
async def delete_other_transport(
    transport_id: str,
    current_user: User = Depends(get_current_user),
):
    ok = svc.delete_other_transport(get_effective_user_id(current_user.id), transport_id)
    if not ok:
        raise HTTPException(404, "Transport not found")
    return {"ok": True}


# ---------------------------------------------------------------------------
# 3D model upload for purchases (expenses.kind == "purchase")
# ---------------------------------------------------------------------------

@router.post("/expenses/{item_id}/model3d")
async def upload_model3d(
    item_id: str,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    if not file.filename:
        raise HTTPException(400, "Brak nazwy pliku")
    content = await file.read()
    if len(content) > _MAX_MODEL_SIZE:
        raise HTTPException(413, f"Plik za duży (max {_MAX_MODEL_SIZE // 1024 // 1024} MB)")
    url = svc.upload_model3d(get_effective_user_id(current_user.id), item_id, content, file.filename)
    if url is None:
        raise HTTPException(404, "Nie znaleziono zakupu lub nieobsługiwany format (.glb, .gltf, .obj, .stl, .fbx)")
    return {"url": url, "ok": True}


@router.delete("/expenses/{item_id}/model3d")
async def delete_model3d(
    item_id: str,
    current_user: User = Depends(get_current_user),
):
    svc.delete_model3d(get_effective_user_id(current_user.id), item_id)
    return {"ok": True}


# ---------------------------------------------------------------------------
# GPX files (attached to any transport record)
# ---------------------------------------------------------------------------

@router.post("/gpx/{transport_type}/{item_id}")
async def upload_gpx(
    transport_type: str,
    item_id: str,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    if transport_type not in ("flight", "car_trip", "other_transport"):
        raise HTTPException(400, "Nieprawidłowy typ transportu")
    if not file.filename or not file.filename.lower().endswith(".gpx"):
        raise HTTPException(400, "Wymagany plik GPX (.gpx)")
    content = await file.read()
    result = svc.upload_gpx(get_effective_user_id(current_user.id), transport_type, item_id, content, file.filename)
    if result is None:
        raise HTTPException(404, "Nie znaleziono rekordu transportu")
    return {"url": result["url"], "stats": result["stats"], "ok": True}


@router.delete("/gpx/{transport_type}/{item_id}")
async def delete_gpx(
    transport_type: str,
    item_id: str,
    current_user: User = Depends(get_current_user),
):
    if transport_type not in ("flight", "car_trip", "other_transport"):
        raise HTTPException(400, "Nieprawidłowy typ transportu")
    svc.delete_gpx(get_effective_user_id(current_user.id), transport_type, item_id)
    return {"ok": True}


# ---------------------------------------------------------------------------
# Accommodation (embedded)
# ---------------------------------------------------------------------------

@router.post("/travels/{travel_id}/accommodations")
async def create_accommodation(
    travel_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    try:
        new_id = svc.add_accommodation(get_effective_user_id(current_user.id), travel_id, body)
    except ValueError:
        raise HTTPException(404, "Travel not found")
    return {"id": new_id, "ok": True}


@router.put("/travels/{travel_id}/accommodations/{acc_id}")
async def update_accommodation(
    travel_id: str,
    acc_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    ok = svc.update_accommodation(get_effective_user_id(current_user.id), travel_id, acc_id, body)
    if not ok:
        raise HTTPException(404, "Accommodation not found")
    return {"ok": True}


@router.delete("/travels/{travel_id}/accommodations/{acc_id}")
async def delete_accommodation(
    travel_id: str,
    acc_id: str,
    current_user: User = Depends(get_current_user),
):
    ok = svc.delete_accommodation(get_effective_user_id(current_user.id), travel_id, acc_id)
    if not ok:
        raise HTTPException(404, "Accommodation not found")
    return {"ok": True}


# ---------------------------------------------------------------------------
# Expenses (activities + purchases — data.kind: "activity" | "purchase")
# ---------------------------------------------------------------------------

@router.post("/travels/{travel_id}/expenses")
async def create_expense_item(
    travel_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    new_id = svc.create_expense_item(get_effective_user_id(current_user.id), travel_id, body)
    return {"id": new_id, "ok": True}


@router.put("/expenses/{item_id}")
async def update_expense_item(
    item_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    ok = svc.update_expense_item(get_effective_user_id(current_user.id), item_id, body)
    if not ok:
        raise HTTPException(404, "Expense item not found")
    return {"ok": True}


@router.delete("/expenses/{item_id}")
async def delete_expense_item(
    item_id: str,
    current_user: User = Depends(get_current_user),
):
    ok = svc.delete_expense_item(get_effective_user_id(current_user.id), item_id)
    if not ok:
        raise HTTPException(404, "Expense item not found")
    return {"ok": True}


# ---------------------------------------------------------------------------
# Photos
# ---------------------------------------------------------------------------

@router.post("/photos/upload")
async def upload_photo(
    file: UploadFile = File(...),
    travel_id: str = Form(...),
    metadata: Optional[str] = Form(default=None),
    current_user: User = Depends(get_current_user),
):
    meta: dict = {}
    if metadata:
        try:
            meta = json.loads(metadata)
        except Exception:
            raise HTTPException(400, "Invalid metadata JSON")

    file_bytes = await file.read()
    _check_image(file, file_bytes)
    uid = get_effective_user_id(current_user.id)
    # Original (pre-HEIC-conversion/resize) byte count — a cheap signal for an
    # accidental re-upload of the exact same file. Checked before upload_image()
    # touches the bytes, so it survives whatever downstream processing does.
    duplicate_of = svc.find_duplicate_photo(uid, len(file_bytes))
    # a camera without GPS writes Polish time: store the time at the place
    if meta.get("date") and meta.get("time") and not meta.get("timezone"):
        from ..services.library_service import camera_time_at_place
        meta.update(camera_time_at_place(uid, travel_id, str(meta["date"]), str(meta["time"]),
                                         meta.get("coordinates"), meta.pop("offset", None)))
    meta.pop("offset", None)
    url = svc.upload_image(
        user_id=uid,
        travel_id=travel_id,
        file_bytes=file_bytes,
        filename=file.filename or "photo.jpg",
        subfolder="photos",
    )

    photo_data: dict = {
        "travelId": travel_id,
        # Canonical path in the blob — create_photo strips signatures anyway, but
        # being explicit here documents that "url" is storage, not a live link.
        "url": strip_media_signature(url),
        "camera": meta.get("camera"),
        "date": meta.get("date"),
        "location": meta.get("location"),
        "description": meta.get("description"),
        "tags": meta.get("tags") or [],
        "fileSize": len(file_bytes),
        **{k: v for k, v in meta.items() if k not in ("camera", "date", "location", "description", "tags")},
    }
    new_id = svc.create_photo(uid, travel_id, photo_data)
    photo_data["id"] = new_id
    if duplicate_of:
        photo_data["duplicateOfId"] = duplicate_of
    return photo_data


@router.post("/photos/upload-video")
async def upload_video(
    file: UploadFile = File(...),
    travel_id: str = Form(...),
    metadata: Optional[str] = Form(default=None),
    current_user: User = Depends(get_admin_user),
):
    """Videos share the "photos" table/gallery — only the admin can add them
    (storage + bandwidth cost), everyone with access to the travel can view."""
    meta: dict = {}
    if metadata:
        try:
            meta = json.loads(metadata)
        except Exception:
            raise HTTPException(400, "Invalid metadata JSON")

    file_bytes = await file.read()
    _check_video(file, file_bytes)
    url = svc.upload_video(
        user_id=get_effective_user_id(current_user.id),
        travel_id=travel_id,
        file_bytes=file_bytes,
        filename=file.filename or "video.mp4",
        subfolder="videos",
    )

    video_data: dict = {
        "travelId": travel_id,
        "url": strip_media_signature(url),
        "mediaType": "video",
        "date": meta.get("date"),
        "location": meta.get("location"),
        "description": meta.get("description"),
        "tags": meta.get("tags") or [],
        **{k: v for k, v in meta.items() if k not in ("date", "location", "description", "tags")},
    }
    new_id = svc.create_photo(get_effective_user_id(current_user.id), travel_id, video_data)
    video_data["id"] = new_id
    return video_data


@router.put("/photos/{photo_id}")
async def update_photo(
    photo_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    ok = svc.update_photo(get_effective_user_id(current_user.id), photo_id, body)
    if not ok:
        raise HTTPException(404, "Photo not found")
    return {"ok": True}


@router.put("/photos/{photo_id}/link")
async def link_photo(
    photo_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    """Tie a photo (upload or NAS item) to one activity, purchase, flight, ride,
    car trip or stay — ``{"kind": null}`` unties it. The id goes into the record's ``photos``.
    ``{"place": true}`` also gives a photo without coordinates the record's place
    (``place`` in the answer). An activity whose hours miss the photo's moment is widened to it (``stretch``
    in the answer; ``{"stretch": false}`` keeps the hours)."""
    from ..services import photo_links
    from ..services.data_service import get_data_service
    kind, record_id = body.get("kind"), body.get("id")
    if kind and (kind not in photo_links.KINDS or not record_id):
        raise HTTPException(400, "Nieznany rodzaj wpisu")
    uid = get_effective_user_id(current_user.id)
    ok = photo_links.link(uid, photo_id, kind or None, record_id)
    if not ok:
        raise HTTPException(404, "Record not found")
    grown = placed = None
    if kind and (kind == "activity" or body.get("place")):
        ds = get_data_service(current_user.id)
        photo = photo_links.load_photo(uid, ds, photo_id)
        if photo and kind == "activity" and body.get("stretch", True) is not False:
            grown = photo_links.stretch_to_photo(uid, ds, photo, record_id)
        # {"place": true}: a photo without coordinates takes the record's place
        if photo and body.get("place"):
            spot = photo_links.place_for(ds, photo, kind, record_id)
            if spot and photo_links.apply_place(uid, photo, spot):
                placed = spot
    return {"ok": True, "linked": photo_links.linked(uid, photo_id), "stretch": grown, "place": placed}


@router.delete("/photos/{photo_id}")
async def delete_photo(
    photo_id: str,
    current_user: User = Depends(get_current_user),
):
    photo = svc.get_photo(get_effective_user_id(current_user.id), photo_id)
    if not photo:
        raise HTTPException(404, "Photo not found")
    # Delete the physical file if URL is present
    url = photo.get("url")
    if url:
        svc.delete_image(url)
    ok = svc.delete_photo(get_effective_user_id(current_user.id), photo_id)
    if not ok:
        raise HTTPException(404, "Photo not found")
    return {"ok": True}


# ---------------------------------------------------------------------------
# Images (general upload/delete)
# ---------------------------------------------------------------------------

@router.post("/images/upload")
async def upload_image(
    file: UploadFile = File(...),
    travel_id: str = Form(...),
    subfolder: str = Form(default="misc"),
    current_user: User = Depends(get_current_user),
):
    file_bytes = await file.read()
    _check_image(file, file_bytes)
    url = svc.upload_image(
        user_id=get_effective_user_id(current_user.id),
        travel_id=travel_id,
        file_bytes=file_bytes,
        filename=file.filename or "image.bin",
        subfolder=subfolder,
    )
    return {"url": url}


@router.post("/documents/upload")
async def upload_document(
    file: UploadFile = File(...),
    travel_id: str = Form(...),
    subfolder: str = Form(default="attachments"),
    current_user: User = Depends(get_current_user),
):
    """Upload a PDF / image / receipt attachment (activities, expenses, tickets)."""
    file_bytes = await file.read()
    _check_document(file, file_bytes)
    safe_subfolder = subfolder if subfolder in ("attachments", "tickets", "souvenirs", "timeline") else "attachments"
    url = svc.upload_document(
        user_id=get_effective_user_id(current_user.id),
        travel_id=travel_id,
        file_bytes=file_bytes,
        filename=file.filename or "attachment.bin",
        subfolder=safe_subfolder,
    )
    return {
        "url": url,
        "filename": file.filename or "attachment.bin",
        "mimeType": (file.content_type or "").split(";")[0].strip().lower(),
        "size": len(file_bytes),
    }


@router.delete("/images")
async def delete_image_file(
    body: Dict[str, Any] = Body(...),
    current_user: User = Depends(get_current_user),
):
    url = body.get("url")
    if not url:
        raise HTTPException(400, "Missing 'url' in body")
    # Security: ensure the URL belongs to the current user's upload folder
    expected_prefix = f"/api/images/uploads/{get_effective_user_id(current_user.id)}/"
    if not url.startswith(expected_prefix):
        raise HTTPException(403, "Cannot delete this file")
    deleted = svc.delete_image(url)
    return {"ok": deleted}
