from fastapi import APIRouter, Depends, Query, HTTPException
from typing import Optional

from ..dependencies import get_current_user
from ..services.user_service import User
from ..services.data_service import get_data_service

router = APIRouter(prefix="/api/expense-items", tags=["expense-items"])


@router.get("")
async def list_expense_items(
    travel_id: Optional[str] = Query(None),
    kind: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    subcategory: Optional[str] = Query(None),
    country: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    per_page: int = Query(100, ge=1, le=500),
    current_user: User = Depends(get_current_user),
):
    ds = get_data_service(current_user.id)
    items = ds.expense_items
    photos_by_id = {p.get("id"): p for p in ds.photos if p.get("id")}

    if travel_id:
        items = [i for i in items if i.get("travelId") == travel_id]
    if kind:
        items = [i for i in items if i.get("kind") == kind]
    if category:
        items = [i for i in items if i.get("category") == category]
    if subcategory:
        items = [i for i in items if i.get("subcategory") == subcategory]
    if country:
        q = country.lower()
        items = [i for i in items if q in (i.get("country") or i.get("location") or "").lower()]
    if search:
        q = search.lower()
        items = [i for i in items if q in (i.get("name") or "").lower() or q in (i.get("location") or "").lower()]

    total = len(items)
    start = (page - 1) * per_page
    page_items = items[start:start + per_page]
    for item in page_items:
        resolved_photos = []
        photo_urls = []
        for photo_ref in item.get("photos") or []:
            if photo_ref in photos_by_id:
                resolved_photos.append(photos_by_id[photo_ref])
            elif isinstance(photo_ref, str):
                photo_urls.append(photo_ref)
        item["photoItems"] = resolved_photos
        item["photoUrls"] = photo_urls
    return {
        "total": total, "page": page, "perPage": per_page,
        "totalPages": (total + per_page - 1) // per_page,
        "items": page_items,
    }


@router.get("/meta")
async def expense_items_meta(current_user: User = Depends(get_current_user)):
    items = get_data_service(current_user.id).expense_items
    categories = sorted({i.get("category") for i in items if i.get("category")})
    subcategories = sorted({i.get("subcategory") for i in items if i.get("subcategory")})
    countries = sorted({i.get("country") for i in items if i.get("country")})
    return {"categories": categories, "subcategories": subcategories, "countries": countries}


@router.get("/{item_id}")
async def get_expense_item(item_id: str, current_user: User = Depends(get_current_user)):
    items = get_data_service(current_user.id).expense_items
    item = next((i for i in items if i.get("id") == item_id), None)
    if not item:
        raise HTTPException(404, "Expense item not found")
    return item
