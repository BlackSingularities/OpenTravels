from fastapi import APIRouter, Depends, Query, HTTPException
from typing import Optional

from ..dependencies import get_current_user
from ..services.user_service import User
from ..services.data_service import get_data_service

router = APIRouter(prefix="/api/photos", tags=["photos"])


@router.get("")
async def list_photos(
    travel_id: Optional[str] = Query(None),
    tag: Optional[str] = Query(None),
    camera: Optional[str] = Query(None),
    year: Optional[int] = Query(None),
    search: Optional[str] = Query(None),
    type: Optional[str] = Query(None, description="'photo' or 'video'; omit for both"),
    sort: Optional[str] = Query(None, description="'missing_location' surfaces photos without coordinates first"),
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
):
    ds = get_data_service(current_user.id)
    photos = ds.photos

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
    if search:
        q = search.lower()
        photos = [
            p for p in photos
            if q in (p.get("description") or "").lower()
            or q in (p.get("location") or "").lower()
            or any(q in t.lower() for t in (p.get("tags") or []))
        ]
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
    photos = get_data_service(current_user.id).photos
    cameras = sorted({p.get("camera") for p in photos if p.get("camera")})
    tags = sorted({t for p in photos for t in (p.get("tags") or [])})
    years = sorted({(p.get("date") or "")[:4] for p in photos if p.get("date")}, reverse=True)
    missing_location = sum(1 for p in photos if not p.get("coordinates"))
    return {"total": len(photos), "cameras": cameras, "tags": tags, "years": years, "missingLocation": missing_location}


@router.get("/{photo_id}")
async def get_photo(photo_id: str, current_user: User = Depends(get_current_user)):
    photos = get_data_service(current_user.id).photos
    photo = next((p for p in photos if p.get("id") == photo_id), None)
    if not photo:
        raise HTTPException(404, "Photo not found")
    return photo
