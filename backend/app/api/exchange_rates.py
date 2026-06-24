from fastapi import APIRouter, Depends

from ..dependencies import get_current_user
from ..services.currency_service import currency_service

router = APIRouter(prefix="/api/exchange-rates", tags=["exchange_rates"])


@router.get("")
async def get_exchange_rates(_: str = Depends(get_current_user)):
    return {"rates": currency_service.rates}
