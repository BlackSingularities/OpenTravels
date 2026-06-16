from fastapi import APIRouter, Depends, Query, HTTPException
from typing import Optional

from ..dependencies import get_current_user
from ..services.data_loader import get_data_loader

router = APIRouter(prefix="/api/photos", tags=["photos"])


@router.get("")
async def list_photos(
    travel_id: Optional[str] = Query(None),
    tag: Optional[str] = Query(None),
    camera: Optional[str] = Query(None),
    year: Optional[int] = Query(None),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    _: str = Depends(get_current_user),
):
    loader = get_data_loader()
    photos = loader.photos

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

    total = len(photos)
    start = (page - 1) * per_page
    end = start + per_page

    return {
        "total": total,
        "page": page,
        "perPage": per_page,
        "totalPages": (total + per_page - 1) // per_page,
        "items": photos[start:end],
    }


@router.get("/meta")
async def photos_meta(_: str = Depends(get_current_user)):
    loader = get_data_loader()
    cameras = sorted({p.get("camera") for p in loader.photos if p.get("camera")})
    tags = sorted({t for p in loader.photos for t in (p.get("tags") or [])})
    years = sorted({(p.get("date") or "")[:4] for p in loader.photos if p.get("date")}, reverse=True)
    return {"cameras": cameras, "tags": tags, "years": years}


@router.get("/{photo_id}")
async def get_photo(photo_id: str, _: str = Depends(get_current_user)):
    loader = get_data_loader()
    photo = next((p for p in loader.photos if p.get("id") == photo_id), None)
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found")
    return photo
