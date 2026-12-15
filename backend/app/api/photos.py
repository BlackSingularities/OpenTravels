from fastapi import APIRouter, Body, Depends, Query, HTTPException
from starlette.concurrency import run_in_threadpool
from pathlib import Path
import re
from typing import List, Optional

from .. import modules
from ..dependencies import get_current_user
from ..services.user_service import User, get_effective_user_id
from ..services.data_service import get_data_service
from ..services import library_service as lib
from ..services import photo_exif_service as exif_service
from ..services.photo_location_hints import location_hints, nearby_gps_photos
from ..services import photo_links
from ..services.photo_time import chronological

router = APIRouter(prefix="/api/photos", tags=["photos"])

# The gallery shows two sources side by side: frames uploaded into the
# application and frames linked from the NAS library (never copied — see
# services/library_service.py). `source` narrows it to one of them.
SOURCE_UPLOAD = "upload"
SOURCE_LIBRARY = "library"


@router.get("")
async def list_photos(
    travel_id: Optional[str] = Query(None),
    tag: Optional[str] = Query(None),
    camera: Optional[str] = Query(None),
    year: Optional[int] = Query(None),
    search: Optional[str] = Query(None),
    type: Optional[str] = Query(None, description="'photo' or 'video'; omit for both"),
    source: Optional[str] = Query(None, description="'upload' or 'library'; omit for both"),
    gps: Optional[str] = Query(None, description="'yes' or 'no'"),
    sort: Optional[str] = Query(None, description="'missing_location' surfaces photos without coordinates first"),
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
):
    uid = get_effective_user_id(current_user.id)
    ds = get_data_service(current_user.id)
    photos = [] if source == SOURCE_LIBRARY else list(ds.photos)

    if photos:
        if type in ("photo", "video"):
            photos = [p for p in photos if (p.get("mediaType") or "photo") == type]
        if travel_id:
            photos = [p for p in photos if p.get("travelId") == travel_id]
        if tag:
            photos = [p for p in photos if tag in (p.get("tags") or [])]
        if camera:
            photos = [p for p in photos if p.get("camera") == camera]
        if year:
            photos = [p for p in photos if (p.get("date") or "").startswith(str(year))]
        if gps == "yes":
            photos = [p for p in photos if p.get("coordinates")]
        elif gps == "no":
            photos = [p for p in photos if not p.get("coordinates")]
        if search:
            q = search.lower()
            photos = [
                p for p in photos
                if q in (p.get("description") or "").lower()
                or q in (p.get("location") or "").lower()
                or any(q in t.lower() for t in (p.get("tags") or []))
            ]
        photos = [{**p, "source": SOURCE_UPLOAD} for p in photos]

    library: list = []
    if source != SOURCE_UPLOAD and not tag and travel_id != "none":
        # Library frames carry no tags, so a tag filter excludes them by definition.
        library, _ = lib.query_items(
            uid, travel_id=travel_id, camera=camera, year=year, search=search,
            media_type=type, gps=gps, order="date_desc",
        )

    # Two sources only merge sensibly on one axis: when the frame was really taken
    # (camera = Polish time, phone = local time — services/photo_time.py), newest first.
    photos = chronological(photos + library, newest_first=True)

    if sort == "missing_location":
        # Stable sort — items without coordinates first, original order preserved within each group.
        photos = sorted(photos, key=lambda p: bool(p.get("coordinates")))

    total = len(photos)
    start = (page - 1) * per_page
    return {
        "total": total, "page": page, "perPage": per_page,
        "totalPages": (total + per_page - 1) // per_page,
        "items": photos[start:start + per_page],
    }


@router.get("/meta")
async def photos_meta(current_user: User = Depends(get_current_user)):
    uid = get_effective_user_id(current_user.id)
    photos = get_data_service(current_user.id).photos
    library = lib.meta(uid) if modules.is_active("library") else {"cameras": [], "years": [], "total": 0, "withoutGps": 0}

    cameras = sorted({p.get("camera") for p in photos if p.get("camera")} | set(library["cameras"]))
    tags = sorted({t for p in photos for t in (p.get("tags") or [])})
    years = sorted({(p.get("date") or "")[:4] for p in photos if p.get("date")} | set(library["years"]), reverse=True)
    missing_location = sum(1 for p in photos if not p.get("coordinates")) + library["withoutGps"]
    return {
        "total": len(photos) + library["total"],
        "uploaded": len(photos),
        "library": library["total"],
        "cameras": cameras, "tags": tags, "years": years,
        "missingLocation": missing_location,
    }


@router.post("/location-hints")
async def photo_location_hints(
    ids: List[str] = Body(..., embed=True),
    current_user: User = Depends(get_current_user),
):
    """What was happening around the moment the selected photos were taken —
    recorder fix, transport in progress, stay, activities, nearby geotagged
    photos — each with coordinates, for placing photos without GPS. NAS (camera)
    times are read as Polish time; see services/photo_location_hints.py."""
    if not ids:
        raise HTTPException(400, "Brak zdjęć")
    uid = get_effective_user_id(current_user.id)
    ds = get_data_service(current_user.id)

    def build():
        wanted = list(dict.fromkeys(ids))[:200]
        uploads = {p.get("id"): p for p in ds.photos}
        photos = []
        for pid in wanted:
            if pid.startswith("lib:"):
                item = lib.get_item(uid, pid)
                if item:
                    item.pop("path")
                    item.pop("mtime")
                    photos.append(item)
            elif pid in uploads:
                photos.append({**uploads[pid], "source": SOURCE_UPLOAD})
        return location_hints(uid, ds, photos)
    return await run_in_threadpool(build)


@router.get("/link-suggestions")
async def link_suggestions(travel_id: str, current_user: User = Depends(get_current_user)):
    """Photos of one trip tied to no record yet, each with the records it was most
    likely taken at (the best first) and the place each record gives it."""
    from ..services import photo_links
    uid = get_effective_user_id(current_user.id)
    ds = get_data_service(current_user.id)
    if not any(t.get("id") == travel_id for t in ds.travels):
        raise HTTPException(404, "Travel not found")
    return await run_in_threadpool(photo_links.suggestions, uid, ds, travel_id)


@router.post("/by-ids")
async def photos_by_ids(
    ids: List[str] = Body(..., embed=True),
    current_user: User = Depends(get_current_user),
):
    """The photos a record points at (its ``photos`` / ``linkedPhotos`` ids), in
    that order — uploads and NAS frames of any trip. Ids that no longer exist are
    left out, so a view never draws an empty frame for them."""
    uid = get_effective_user_id(current_user.id)
    ds = get_data_service(current_user.id)

    def build():
        wanted = [i for i in dict.fromkeys(ids) if isinstance(i, str)][:300]
        uploads = {p.get("id"): p for p in ds.photos}
        out = []
        for pid in wanted:
            if pid.startswith("lib:"):
                if not modules.is_active("library"):
                    continue
                item = lib.get_item(uid, pid)
                if item and not item.get("hidden"):
                    item.pop("path", None)
                    item.pop("mtime", None)
                    out.append(item)
            elif pid in uploads:
                out.append({**uploads[pid], "source": SOURCE_UPLOAD})
        return out
    return await run_in_threadpool(build)


@router.get("/{photo_id}/nearby-gps")
async def get_nearby_gps_photos(
    photo_id: str,
    minutes: int = Query(30, ge=5, le=180),
    current_user: User = Depends(get_current_user),
):
    """Photos with a place taken up to `minutes` before/after this one, by the
    moment the server computed for each (NAS camera time = Polish time)."""
    uid = get_effective_user_id(current_user.id)
    ds = get_data_service(current_user.id)

    def build():
        photo = photo_links.load_photo(uid, ds, photo_id)
        if not photo:
            raise HTTPException(404, "Photo not found")
        return nearby_gps_photos(uid, ds, photo, minutes)
    return await run_in_threadpool(build)


@router.get("/{photo_id}/links")
async def get_photo_links(
    photo_id: str,
    all: bool = Query(False, description="also the trip's other records, for a search by name"),
    current_user: User = Depends(get_current_user),
):
    """The record the photo is tied to (if any) and the trip's records close to
    its moment — a leg in progress first. With ``all`` the rest of the trip
    follows (``near: false``); an activity whose hours miss the photo carries
    ``stretch``, the hours it gets when linked."""
    uid = get_effective_user_id(current_user.id)
    ds = get_data_service(current_user.id)

    def build():
        photo = photo_links.load_photo(uid, ds, photo_id)
        if not photo:
            raise HTTPException(404, "Photo not found")
        refs = photo_links.linked(uid, photo_id)
        return {"linked": refs, "records": photo_links.describe(ds, refs),
                "candidates": photo_links.candidates(ds, photo, everything=all)}
    return await run_in_threadpool(build)


@router.get("/{photo_id}/exif")
async def get_photo_exif(photo_id: str, current_user: User = Depends(get_current_user)):
    """Everything the file knows about itself — same shape for uploads and NAS
    frames. NAS reads go through the library's own pool (with a timeout), local
    uploads through the threadpool; the event loop never blocks on a file."""
    if photo_id.startswith("lib:"):
        item = lib.get_item(get_effective_user_id(current_user.id), photo_id)
        if not item:
            raise HTTPException(404, "Photo not found")

        def read():
            path = Path(item.pop("path"))
            item.pop("mtime")
            return exif_service.photo_exif(item, path if path.is_file() else None)
        try:
            return await lib.run_on_nas(read, interactive=True)
        except lib.NasUnavailable:
            raise HTTPException(503, "NAS nie odpowiada — spróbuj za chwilę")
    photos = get_data_service(current_user.id).photos
    photo = next((p for p in photos if p.get("id") == photo_id), None)
    if not photo:
        raise HTTPException(404, "Photo not found")
    path = exif_service.upload_file_path(photo.get("imagePath") or photo.get("url"))
    meta = await run_in_threadpool(exif_service.photo_exif, {**photo, "source": SOURCE_UPLOAD}, path)
    # an older upload lost its EXIF when it was shrunk: read it from the NAS original
    if meta.get("mediaType") == "photo" and exif_service.lacks_exif(meta) and modules.is_active("library"):
        name = re.sub(r"^[0-9a-f]{12}_", "", (path.name if path else "") or str(photo.get("filename") or ""))
        twin = await run_in_threadpool(lib.twin_path, get_effective_user_id(current_user.id), name, photo.get("date"))
        if twin:
            try:
                theirs = await lib.run_on_nas(lambda: exif_service.read_file_meta(Path(twin)), interactive=True)
                meta = exif_service.borrow(meta, theirs, Path(twin).name)
            except lib.NasUnavailable:
                pass
    return meta


@router.get("/{photo_id}")
async def get_photo(photo_id: str, current_user: User = Depends(get_current_user)):
    if photo_id.startswith("lib:"):
        item = lib.get_item(get_effective_user_id(current_user.id), photo_id)
        if not item:
            raise HTTPException(404, "Photo not found")
        item.pop("path")
        item.pop("mtime")
        return item
    photos = get_data_service(current_user.id).photos
    photo = next((p for p in photos if p.get("id") == photo_id), None)
    if not photo:
        raise HTTPException(404, "Photo not found")
    return {**photo, "source": SOURCE_UPLOAD}
