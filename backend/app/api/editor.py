import json
from typing import Any, Dict, Optional

from fastapi import APIRouter, Body, Depends, File, Form, HTTPException, Query, UploadFile

from ..dependencies import get_writable_user
from ..services.user_service import User, get_effective_user_id
from ..services import editor_service as svc

router = APIRouter(prefix="/api/editor", tags=["editor"])

_MAX_IMAGE_SIZE = 30 * 1024 * 1024  # 30 MB
_MAX_MODEL_SIZE = 50 * 1024 * 1024  # 50 MB
_MAX_DOCUMENT_SIZE = 30 * 1024 * 1024  # 30 MB
_ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"}
# Documents (receipts, tickets, PDFs) attachable to activities / expenses / transport.
_ALLOWED_DOCUMENT_TYPES = _ALLOWED_IMAGE_TYPES | {
    "application/pdf",
    "application/octet-stream",  # some browsers send this for .pdf
    "text/plain",
}
_ALLOWED_DOCUMENT_EXTS = {".pdf", ".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic", ".heif", ".txt"}


def _check_image(file: UploadFile, data: bytes) -> None:
    if len(data) > _MAX_IMAGE_SIZE:
        raise HTTPException(413, f"Plik za duży (max {_MAX_IMAGE_SIZE // 1024 // 1024} MB)")
    content_type = (file.content_type or "").split(";")[0].strip().lower()
    if content_type and content_type not in _ALLOWED_IMAGE_TYPES:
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
    current_user: User = Depends(get_writable_user),
):
    new_id = svc.create_travel(get_effective_user_id(current_user.id), body)
    return {"id": new_id, "ok": True}


@router.put("/travels/{travel_id}")
async def update_travel(
    travel_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_writable_user),
):
    ok = svc.update_travel(get_effective_user_id(current_user.id), travel_id, body)
    if not ok:
        raise HTTPException(404, "Travel not found")
    return {"ok": True}


@router.delete("/travels/{travel_id}")
async def delete_travel(
    travel_id: str,
    current_user: User = Depends(get_writable_user),
):
    ok = svc.delete_travel(get_effective_user_id(current_user.id), travel_id)
    if not ok:
        raise HTTPException(404, "Travel not found")
    return {"ok": True}


# ---------------------------------------------------------------------------
# Flights
# ---------------------------------------------------------------------------

@router.post("/travels/{travel_id}/flights")
async def create_flight(
    travel_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_writable_user),
):
    new_id = svc.create_flight(get_effective_user_id(current_user.id), travel_id, body)
    return {"id": new_id, "ok": True}


@router.put("/flights/{flight_id}")
async def update_flight(
    flight_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_writable_user),
):
    ok = svc.update_flight(get_effective_user_id(current_user.id), flight_id, body)
    if not ok:
        raise HTTPException(404, "Flight not found")
    return {"ok": True}


@router.delete("/flights/{flight_id}")
async def delete_flight(
    flight_id: str,
    current_user: User = Depends(get_writable_user),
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
    current_user: User = Depends(get_writable_user),
):
    new_id = svc.create_car_trip(get_effective_user_id(current_user.id), travel_id, body)
    return {"id": new_id, "ok": True}


@router.put("/car-trips/{trip_id}")
async def update_car_trip(
    trip_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_writable_user),
):
    ok = svc.update_car_trip(get_effective_user_id(current_user.id), trip_id, body)
    if not ok:
        raise HTTPException(404, "Car trip not found")
    return {"ok": True}


@router.delete("/car-trips/{trip_id}")
async def delete_car_trip(
    trip_id: str,
    current_user: User = Depends(get_writable_user),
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
    current_user: User = Depends(get_writable_user),
):
    new_id = svc.create_other_transport(get_effective_user_id(current_user.id), travel_id, body)
    return {"id": new_id, "ok": True}


@router.put("/other-transports/{transport_id}")
async def update_other_transport(
    transport_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_writable_user),
):
    ok = svc.update_other_transport(get_effective_user_id(current_user.id), transport_id, body)
    if not ok:
        raise HTTPException(404, "Transport not found")
    return {"ok": True}


@router.delete("/other-transports/{transport_id}")
async def delete_other_transport(
    transport_id: str,
    current_user: User = Depends(get_writable_user),
):
    ok = svc.delete_other_transport(get_effective_user_id(current_user.id), transport_id)
    if not ok:
        raise HTTPException(404, "Transport not found")
    return {"ok": True}


# ---------------------------------------------------------------------------
# 3D model upload for souvenirs
# ---------------------------------------------------------------------------

@router.post("/souvenirs/{souvenir_id}/model3d")
async def upload_model3d(
    souvenir_id: str,
    file: UploadFile = File(...),
    current_user: User = Depends(get_writable_user),
):
    if not file.filename:
        raise HTTPException(400, "Brak nazwy pliku")
    content = await file.read()
    if len(content) > _MAX_MODEL_SIZE:
        raise HTTPException(413, f"Plik za duży (max {_MAX_MODEL_SIZE // 1024 // 1024} MB)")
    url = svc.upload_model3d(get_effective_user_id(current_user.id), souvenir_id, content, file.filename)
    if url is None:
        raise HTTPException(404, "Nie znaleziono zakupu lub nieobsługiwany format (.glb, .gltf, .obj, .stl, .fbx)")
    return {"url": url, "ok": True}


@router.delete("/souvenirs/{souvenir_id}/model3d")
async def delete_model3d(
    souvenir_id: str,
    current_user: User = Depends(get_writable_user),
):
    svc.delete_model3d(get_effective_user_id(current_user.id), souvenir_id)
    return {"ok": True}


# ---------------------------------------------------------------------------
# GPX files (attached to any transport record)
# ---------------------------------------------------------------------------

@router.post("/gpx/{transport_type}/{item_id}")
async def upload_gpx(
    transport_type: str,
    item_id: str,
    file: UploadFile = File(...),
    current_user: User = Depends(get_writable_user),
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
    current_user: User = Depends(get_writable_user),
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
    current_user: User = Depends(get_writable_user),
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
    current_user: User = Depends(get_writable_user),
):
    ok = svc.update_accommodation(get_effective_user_id(current_user.id), travel_id, acc_id, body)
    if not ok:
        raise HTTPException(404, "Accommodation not found")
    return {"ok": True}


@router.delete("/travels/{travel_id}/accommodations/{acc_id}")
async def delete_accommodation(
    travel_id: str,
    acc_id: str,
    current_user: User = Depends(get_writable_user),
):
    ok = svc.delete_accommodation(get_effective_user_id(current_user.id), travel_id, acc_id)
    if not ok:
        raise HTTPException(404, "Accommodation not found")
    return {"ok": True}


# ---------------------------------------------------------------------------
# Timeline (embedded)
# ---------------------------------------------------------------------------

@router.post("/travels/{travel_id}/timeline")
async def create_timeline_event(
    travel_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_writable_user),
):
    try:
        new_id = svc.add_timeline_event(get_effective_user_id(current_user.id), travel_id, body)
    except ValueError:
        raise HTTPException(404, "Travel not found")
    return {"id": new_id, "ok": True}


@router.put("/travels/{travel_id}/timeline/{event_id}")
async def update_timeline_event(
    travel_id: str,
    event_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_writable_user),
):
    ok = svc.update_timeline_event(get_effective_user_id(current_user.id), travel_id, event_id, body)
    if not ok:
        raise HTTPException(404, "Timeline event not found")
    return {"ok": True}


@router.delete("/travels/{travel_id}/timeline/{event_id}")
async def delete_timeline_event(
    travel_id: str,
    event_id: str,
    current_user: User = Depends(get_writable_user),
):
    ok = svc.delete_timeline_event(get_effective_user_id(current_user.id), travel_id, event_id)
    if not ok:
        raise HTTPException(404, "Timeline event not found")
    return {"ok": True}


@router.delete("/travels/{travel_id}/timeline-by-match")
async def delete_timeline_event_by_match(
    travel_id: str,
    name: str = Query(...),
    date: str = Query(...),
    current_user: User = Depends(get_writable_user),
):
    ok = svc.delete_timeline_event_by_match(get_effective_user_id(current_user.id), travel_id, name, date)
    if not ok:
        raise HTTPException(404, "Timeline event not found")
    return {"ok": True}


# ---------------------------------------------------------------------------
# Souvenirs
# ---------------------------------------------------------------------------

@router.post("/travels/{travel_id}/souvenirs")
async def create_souvenir(
    travel_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_writable_user),
):
    new_id = svc.create_souvenir(get_effective_user_id(current_user.id), travel_id, body)
    return {"id": new_id, "ok": True}


@router.put("/souvenirs/{souvenir_id}")
async def update_souvenir(
    souvenir_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_writable_user),
):
    ok = svc.update_souvenir(get_effective_user_id(current_user.id), souvenir_id, body)
    if not ok:
        raise HTTPException(404, "Souvenir not found")
    return {"ok": True}


@router.delete("/souvenirs/{souvenir_id}")
async def delete_souvenir(
    souvenir_id: str,
    current_user: User = Depends(get_writable_user),
):
    ok = svc.delete_souvenir(get_effective_user_id(current_user.id), souvenir_id)
    if not ok:
        raise HTTPException(404, "Souvenir not found")
    return {"ok": True}


# ---------------------------------------------------------------------------
# Photos
# ---------------------------------------------------------------------------

@router.post("/photos/upload")
async def upload_photo(
    file: UploadFile = File(...),
    travel_id: str = Form(...),
    metadata: Optional[str] = Form(default=None),
    current_user: User = Depends(get_writable_user),
):
    meta: dict = {}
    if metadata:
        try:
            meta = json.loads(metadata)
        except Exception:
            raise HTTPException(400, "Invalid metadata JSON")

    file_bytes = await file.read()
    _check_image(file, file_bytes)
    url = svc.upload_image(
        user_id=get_effective_user_id(current_user.id),
        travel_id=travel_id,
        file_bytes=file_bytes,
        filename=file.filename or "photo.jpg",
        subfolder="photos",
    )

    photo_data: dict = {
        "travelId": travel_id,
        "url": url,
        "camera": meta.get("camera"),
        "date": meta.get("date"),
        "location": meta.get("location"),
        "description": meta.get("description"),
        "tags": meta.get("tags") or [],
        **{k: v for k, v in meta.items() if k not in ("camera", "date", "location", "description", "tags")},
    }
    new_id = svc.create_photo(get_effective_user_id(current_user.id), travel_id, photo_data)
    photo_data["id"] = new_id
    return photo_data


@router.put("/photos/{photo_id}")
async def update_photo(
    photo_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_writable_user),
):
    ok = svc.update_photo(get_effective_user_id(current_user.id), photo_id, body)
    if not ok:
        raise HTTPException(404, "Photo not found")
    return {"ok": True}


@router.delete("/photos/{photo_id}")
async def delete_photo(
    photo_id: str,
    current_user: User = Depends(get_writable_user),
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
    current_user: User = Depends(get_writable_user),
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
    current_user: User = Depends(get_writable_user),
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
    current_user: User = Depends(get_writable_user),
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
