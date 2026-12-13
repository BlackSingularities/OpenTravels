"""GPS recorder endpoints ("Rejestrator").

Recording, uploading fixes, notes, photos, imports and the deterministic
analysis are available to every writable account; the AI refinement pass runs
on the separate recorder model and is metered like the other AI features.
"""
import json
from typing import Any, Dict, Optional

from fastapi import APIRouter, Body, Depends, File, Form, HTTPException, Request, UploadFile
from slowapi import Limiter
from slowapi.util import get_remote_address

from ..dependencies import get_current_user
from ..services import editor_service
from ..services import recorder_service as svc
from ..services.media_security import strip_media_signature
from .. import modules
from ..services.user_service import User, get_effective_user_id
from .editor import _check_image

router = APIRouter(prefix="/api/recorder", tags=["recorder"])
limiter = Limiter(key_func=get_remote_address)

_MAX_TRACK_FILE = 40 * 1024 * 1024


def _uid(user: User) -> int:
    return get_effective_user_id(user.id)


def _not_found():
    raise HTTPException(404, "Nie znaleziono rejestracji")


@router.get("/recordings")
async def list_recordings(current_user: User = Depends(get_current_user)):
    return svc.list_recordings(_uid(current_user))


@router.post("/recordings")
async def create_recording(body: Dict[str, Any] = Body(default={}), current_user: User = Depends(get_current_user)):
    try:
        return svc.create_recording(_uid(current_user), body)
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.get("/recordings/{rec_id}")
async def get_recording(rec_id: str, current_user: User = Depends(get_current_user)):
    rec = svc.get_recording(_uid(current_user), rec_id)
    if rec is None:
        _not_found()
    return rec


@router.put("/recordings/{rec_id}")
async def update_recording(rec_id: str, body: Dict[str, Any] = Body(default={}), current_user: User = Depends(get_current_user)):
    rec = svc.update_recording(_uid(current_user), rec_id, body)
    if rec is None:
        _not_found()
    return rec


@router.delete("/recordings/{rec_id}")
async def delete_recording(rec_id: str, current_user: User = Depends(get_current_user)):
    if not svc.delete_recording(_uid(current_user), rec_id):
        _not_found()
    return {"ok": True}


@router.post("/recordings/{rec_id}/points")
async def add_points(rec_id: str, body: Dict[str, Any] = Body(default={}), current_user: User = Depends(get_current_user)):
    points = body.get("points")
    if not isinstance(points, list):
        raise HTTPException(400, "Brak listy punktów")
    try:
        return svc.add_points(_uid(current_user), rec_id, points)
    except LookupError:
        _not_found()
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.get("/recordings/{rec_id}/track")
async def track(rec_id: str, current_user: User = Depends(get_current_user)):
    return svc.track_preview(_uid(current_user), rec_id)


@router.post("/recordings/{rec_id}/import")
async def import_track(
    rec_id: str,
    file: UploadFile = File(...),
    start: Optional[str] = Form(default=None),
    end: Optional[str] = Form(default=None),
    replace: bool = Form(default=True),
    current_user: User = Depends(get_current_user),
):
    data = await file.read()
    if len(data) > _MAX_TRACK_FILE:
        raise HTTPException(413, "Plik za duży (max 40 MB)")
    try:
        return svc.import_track(_uid(current_user), rec_id, data, file.filename or "", start, end, replace)
    except LookupError:
        _not_found()
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.post("/recordings/{rec_id}/notes")
async def add_note(rec_id: str, body: Dict[str, Any] = Body(default={}), current_user: User = Depends(get_current_user)):
    try:
        return svc.add_note(_uid(current_user), rec_id, body)
    except LookupError:
        _not_found()
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.put("/recordings/{rec_id}/notes/{note_id}")
async def update_note(rec_id: str, note_id: str, body: Dict[str, Any] = Body(default={}), current_user: User = Depends(get_current_user)):
    if not svc.update_note(_uid(current_user), rec_id, note_id, str(body.get("text") or "")):
        _not_found()
    return {"ok": True}


@router.delete("/recordings/{rec_id}/notes/{note_id}")
async def delete_note(rec_id: str, note_id: str, current_user: User = Depends(get_current_user)):
    if not svc.update_note(_uid(current_user), rec_id, note_id, None):
        _not_found()
    return {"ok": True}


@router.post("/recordings/{rec_id}/photos")
async def upload_photo(
    rec_id: str,
    file: UploadFile = File(...),
    metadata: Optional[str] = Form(default=None),
    current_user: User = Depends(get_current_user),
):
    """A photo taken in the recorder. Goes straight into the recording's travel
    (or stays travel-less until the draft is applied) with the phone's position."""
    uid = _uid(current_user)
    try:
        meta = json.loads(metadata) if metadata else {}
    except json.JSONDecodeError:
        raise HTTPException(400, "Invalid metadata JSON")
    try:
        travel_id = svc.recording_travel_id(uid, rec_id)
    except LookupError:
        _not_found()
    file_bytes = await file.read()
    _check_image(file, file_bytes)
    url = editor_service.upload_image(
        user_id=uid, travel_id=travel_id or "recorder", file_bytes=file_bytes,
        filename=file.filename or "photo.jpg", subfolder="photos",
    )
    photo = {
        "travelId": travel_id,
        "url": strip_media_signature(url),
        "date": meta.get("date"),
        "coordinates": meta.get("coordinates"),
        "description": meta.get("description"),
        "camera": meta.get("camera"),
        "tags": meta.get("tags") or [],
        "fileSize": len(file_bytes),
        "recordingId": rec_id,
    }
    photo_id = editor_service.create_photo(uid, travel_id, photo)
    svc.attach_photo(uid, rec_id, photo_id)
    return {"id": photo_id, "url": url}


@router.post("/recordings/{rec_id}/analyze")
@limiter.limit("20/minute")
async def analyze(
    request: Request,
    rec_id: str,
    body: Dict[str, Any] = Body(default={}),
    current_user: User = Depends(get_current_user),
):
    use_ai = bool(body.get("ai"))
    if use_ai:
        modules.require("ai")
    try:
        return svc.analyze(_uid(current_user), rec_id, use_ai=use_ai)
    except LookupError:
        _not_found()
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    except RuntimeError as exc:
        raise HTTPException(502, str(exc))


@router.post("/recordings/{rec_id}/merge")
async def merge(rec_id: str, body: Dict[str, Any] = Body(default={}), current_user: User = Depends(get_current_user)):
    """Join legs ``from``..``to`` of the draft into one (a technical stop between them);
    ``{"split": key}`` puts a merged leg's parts back."""
    try:
        if body.get("split"):
            return svc.split_move(_uid(current_user), rec_id, str(body["split"]))
        return svc.merge_moves(_uid(current_user), rec_id, str(body.get("from") or ""), str(body.get("to") or ""))
    except LookupError:
        _not_found()
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.post("/recordings/{rec_id}/apply")
async def apply(rec_id: str, body: Dict[str, Any] = Body(default={}), current_user: User = Depends(get_current_user)):
    try:
        return svc.apply_draft(_uid(current_user), rec_id, body)
    except LookupError:
        _not_found()
    except ValueError as exc:
        raise HTTPException(400, str(exc))
