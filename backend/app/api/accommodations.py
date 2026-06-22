from fastapi import APIRouter, Depends, Query
from typing import Optional

from ..dependencies import get_current_user
from ..services.user_service import User
from ..services.data_service import get_data_service
from ..services.currency_service import currency_service

router = APIRouter(prefix="/api/accommodations", tags=["accommodations"])


def _with_pln(item: dict) -> dict:
    try:
        price = float(item.get("price")) if item.get("price") is not None else None
    except (TypeError, ValueError):
        price = None
    currency = item.get("currency", "PLN")
    date = (item.get("checkIn") or "")[:10] or None
    if price and currency and currency != "PLN":
        return {**item, "pricePln": currency_service.convert_to_pln(price, currency, date)}
    return {**item, "pricePln": price}


@router.get("")
async def list_accommodations(
    travel_id: Optional[str] = Query(None),
    country: Optional[str] = Query(None),
    provider: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
):
    ds = get_data_service(current_user.id)
    accs = ds.get_accommodations()
    if travel_id:
        accs = [a for a in accs if a.get("travelId") == travel_id]
    if country:
        accs = [a for a in accs if country.lower() in (a.get("address") or "").lower()]
    if provider:
        accs = [a for a in accs if a.get("usługodawca") == provider]
    if search:
        q = search.lower()
        accs = [
            a for a in accs
            if q in (a.get("name") or "").lower() or q in (a.get("city") or "").lower()
        ]
    return [_with_pln(a) for a in accs]


@router.get("/meta")
async def accommodations_meta(current_user: User = Depends(get_current_user)):
    accs = get_data_service(current_user.id).get_accommodations()
    providers = sorted({a.get("usługodawca") for a in accs if a.get("usługodawca")})
    return {"providers": providers}
