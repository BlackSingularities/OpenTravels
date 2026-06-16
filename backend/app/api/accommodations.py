from fastapi import APIRouter, Depends, Query
from typing import Optional

from ..dependencies import get_current_user
from ..services.data_loader import get_data_loader
from ..services.currency_service import currency_service

router = APIRouter(prefix="/api/accommodations", tags=["accommodations"])


def _with_pln(item: dict) -> dict:
    price = item.get("price")
    currency = item.get("currency", "PLN")
    date = (item.get("checkIn") or "")[:10] or None
    if price and currency and currency != "PLN":
        item = {**item, "pricePln": currency_service.convert_to_pln(price, currency, date)}
    else:
        item = {**item, "pricePln": price}
    return item


@router.get("")
async def list_accommodations(
    travel_id: Optional[str] = Query(None),
    country: Optional[str] = Query(None),
    provider: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    _: str = Depends(get_current_user),
):
    loader = get_data_loader()
    accommodations = loader.get_accommodations()

    if travel_id:
        accommodations = [a for a in accommodations if a.get("travelId") == travel_id]
    if country:
        accommodations = [
            a for a in accommodations
            if country.lower() in (a.get("address") or "").lower()
        ]
    if provider:
        accommodations = [a for a in accommodations if a.get("usługodawca") == provider]
    if search:
        q = search.lower()
        accommodations = [
            a for a in accommodations
            if q in (a.get("name") or "").lower()
            or q in (a.get("city") or "").lower()
            or q in (a.get("address") or "").lower()
        ]

    return [_with_pln(a) for a in accommodations]


@router.get("/meta")
async def accommodations_meta(_: str = Depends(get_current_user)):
    loader = get_data_loader()
    accs = loader.get_accommodations()
    providers = sorted({a.get("usługodawca") for a in accs if a.get("usługodawca")})
    return {"providers": providers}
