from fastapi import APIRouter, Depends, Query, HTTPException
from typing import Optional

from ..dependencies import get_current_user
from ..services.user_service import User
from ..services.data_service import get_data_service
from ..services.currency_service import currency_service

router = APIRouter(prefix="/api/souvenirs", tags=["souvenirs"])


def _add_pln(item: dict) -> dict:
    try:
        price = float(item.get("price")) if item.get("price") is not None else None
    except (TypeError, ValueError):
        price = None
    currency = item.get("currency", "PLN")
    date = (item.get("date") or "")[:10] or None
    if price and currency and currency != "PLN":
        return {**item, "pricePln": currency_service.convert_to_pln(price, currency, date)}
    return {**item, "pricePln": price}


@router.get("")
async def list_souvenirs(
    travel_id: Optional[str] = Query(None),
    type_: Optional[str] = Query(None, alias="type"),
    country: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
):
    souvenirs = get_data_service(current_user.id).souvenirs
    if travel_id:
        souvenirs = [s for s in souvenirs if s.get("travelId") == travel_id]
    if type_:
        souvenirs = [s for s in souvenirs if s.get("type") == type_]
    if country:
        souvenirs = [s for s in souvenirs if s.get("country") == country]
    if search:
        q = search.lower()
        souvenirs = [
            s for s in souvenirs
            if q in (s.get("name") or "").lower()
            or q in (s.get("location") or "").lower()
        ]
    total = len(souvenirs)
    start = (page - 1) * per_page
    return {
        "total": total, "page": page, "perPage": per_page,
        "totalPages": (total + per_page - 1) // per_page,
        "items": [_add_pln(s) for s in souvenirs[start:start + per_page]],
    }


@router.get("/meta")
async def souvenirs_meta(current_user: User = Depends(get_current_user)):
    souvenirs = get_data_service(current_user.id).souvenirs
    types = sorted({s.get("type") for s in souvenirs if s.get("type")})
    countries = sorted({s.get("country") for s in souvenirs if s.get("country")})
    return {"types": types, "countries": countries}


@router.get("/{souvenir_id}")
async def get_souvenir(souvenir_id: str, current_user: User = Depends(get_current_user)):
    souvenirs = get_data_service(current_user.id).souvenirs
    s = next((s for s in souvenirs if s.get("id") == souvenir_id), None)
    if not s:
        raise HTTPException(404, "Souvenir not found")
    return s
