from fastapi import APIRouter, Depends

from ..dependencies import get_current_user
from ..services.data_loader import get_data_loader

router = APIRouter(prefix="/api/exchange-rates", tags=["exchange_rates"])


@router.get("")
async def get_exchange_rates(_: str = Depends(get_current_user)):
    loader = get_data_loader()
    return {"rates": loader.exchange_rates}
