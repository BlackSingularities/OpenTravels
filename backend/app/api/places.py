from fastapi import APIRouter, Depends, Query
from typing import Optional

from ..dependencies import get_current_user
from ..services.user_service import User
from ..services.data_service import get_data_service

router = APIRouter(prefix="/api/places", tags=["places"])


@router.get("")
async def list_places(
    travel_id: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    subcategory: Optional[str] = Query(None),
    country: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    per_page: int = Query(100, ge=1, le=500),
    current_user: User = Depends(get_current_user),
):
    ds = get_data_service(current_user.id)
    places = ds.get_all_places()
    photos_by_id = {p.get("id"): p for p in ds.photos if p.get("id")}
    if travel_id:
        places = [p for p in places if p.get("travelId") == travel_id]
    if category:
        places = [p for p in places if p.get("category") == category]
    if subcategory:
        places = [p for p in places if p.get("subcategory") == subcategory]
    if country:
        q = country.lower()
        places = [p for p in places if q in (p.get("location") or "").lower()]
    if search:
        q = search.lower()
        places = [p for p in places if q in (p.get("name") or "").lower() or q in (p.get("location") or "").lower()]

    total = len(places)
    start = (page - 1) * per_page
    page_items = places[start:start + per_page]
    for place in page_items:
        resolved_photos = []
        photo_urls = []
        for photo_ref in place.get("photos") or []:
            if photo_ref in photos_by_id:
                resolved_photos.append(photos_by_id[photo_ref])
            elif isinstance(photo_ref, str):
                photo_urls.append(photo_ref)
        place["photoItems"] = resolved_photos
        place["photoUrls"] = photo_urls
    return {
        "total": total, "page": page, "perPage": per_page,
        "totalPages": (total + per_page - 1) // per_page,
        "items": page_items,
    }


@router.get("/meta")
async def places_meta(current_user: User = Depends(get_current_user)):
    places = get_data_service(current_user.id).get_all_places()
    cats = sorted({p.get("category") for p in places if p.get("category")})
    subcats = sorted({p.get("subcategory") for p in places if p.get("subcategory")})
    return {"categories": cats, "subcategories": subcats}
