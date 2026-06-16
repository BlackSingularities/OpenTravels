from fastapi import APIRouter, Depends, Query
from typing import Optional

from ..dependencies import get_current_user
from ..services.data_loader import get_data_loader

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
    _: str = Depends(get_current_user),
):
    loader = get_data_loader()
    places = loader.get_all_places()

    if travel_id:
        places = [p for p in places if p.get("travelId") == travel_id]
    if category:
        places = [p for p in places if p.get("category") == category]
    if subcategory:
        places = [p for p in places if p.get("subcategory") == subcategory]
    if country:
        q = country.lower()
        places = [
            p for p in places
            if q in (p.get("location") or "").lower()
            or q in (p.get("address") or "").lower()
        ]
    if search:
        q = search.lower()
        places = [
            p for p in places
            if q in (p.get("name") or "").lower()
            or q in (p.get("description") or "").lower()
            or q in (p.get("location") or "").lower()
        ]

    total = len(places)
    start = (page - 1) * per_page
    return {
        "total": total,
        "page": page,
        "perPage": per_page,
        "totalPages": (total + per_page - 1) // per_page,
        "items": places[start:start + per_page],
    }


@router.get("/meta")
async def places_meta(_: str = Depends(get_current_user)):
    loader = get_data_loader()
    places = loader.get_all_places()
    categories = sorted({p.get("category") for p in places if p.get("category")})
    subcategories = sorted({p.get("subcategory") for p in places if p.get("subcategory")})
    return {"categories": categories, "subcategories": subcategories}
