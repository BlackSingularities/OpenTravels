from fastapi import APIRouter, Depends, Query
from typing import Optional

from ..dependencies import get_current_user
from ..services.user_service import User
from ..services.data_service import get_data_service
from ..services.currency_service import currency_service
from ..services.canonical import effective_checkin
from ..instance import main_currency

router = APIRouter(prefix="/api/accommodations", tags=["accommodations"])


def _with_pln(item: dict) -> dict:
    try:
        price = float(item.get("price")) if item.get("price") is not None else None
    except (TypeError, ValueError):
        price = None
    currency = item.get("currency", main_currency())
    date = (effective_checkin(item) or "")[:10] or None
    if item.get("pricePln") is not None:
        try:
            return {**item, "pricePln": float(item["pricePln"])}
        except (TypeError, ValueError):
            return dict(item)
    if not price or str(currency).upper() == main_currency():
        return {**item, "pricePln": price}
    # Legacy-only fallback. New and backfilled records already carry pricePln,
    # so the normal read path performs no conversion and no network request.
    conversion = currency_service.convert(price, currency, date)
    return {**item, **({"pricePln": conversion["amountPln"]} if conversion else {})}


def _provider(item: dict) -> str | None:
    return item.get("provider") or item.get("usługodawca") or item.get("usĹ‚ugodawca")


def _country_from_address(address: str | None, travel_countries: list | None = None) -> str | None:
    if address:
        parts = [p.strip() for p in address.split(",") if p.strip()]
        if parts:
            return parts[-1]
    if travel_countries and len(travel_countries) == 1:
        return travel_countries[0]
    return None


def _normalize_accommodation(item: dict) -> dict:
    result = dict(item)
    result["provider"] = _provider(result)
    result["country"] = result.get("country") or _country_from_address(
        result.get("address"),
        result.get("travelCountries"),
    )
    return result


@router.get("")
async def list_accommodations(
    travel_id: Optional[str] = Query(None),
    country: Optional[str] = Query(None),
    provider: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
):
    ds = get_data_service(current_user.id)
    accs = [_normalize_accommodation(a) for a in ds.get_accommodations()]
    if travel_id:
        accs = [a for a in accs if a.get("travelId") == travel_id]
    if country:
        accs = [a for a in accs if a.get("country") == country]
    if provider:
        accs = [a for a in accs if a.get("provider") == provider]
    if search:
        q = search.lower()
        accs = [
            a for a in accs
            if q in (a.get("name") or "").lower()
            or q in (a.get("city") or "").lower()
            or q in (a.get("address") or "").lower()
        ]
    return [_with_pln(a) for a in accs]


@router.get("/meta")
async def accommodations_meta(current_user: User = Depends(get_current_user)):
    accs = [_normalize_accommodation(a) for a in get_data_service(current_user.id).get_accommodations()]
    providers = sorted({a.get("provider") for a in accs if a.get("provider")})
    countries = sorted({a.get("country") for a in accs if a.get("country")})
    return {"providers": providers, "countries": countries}
