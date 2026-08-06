from fastapi import APIRouter, Depends

from ..dependencies import get_statistics_user
from ..services.user_service import User
from ..services.data_service import get_data_service
from ..services.statistics_service import calculate_statistics, calculate_airport_statistics, calculate_transport_statistics

router = APIRouter(prefix="/api/statistics", tags=["statistics"])


@router.get("")
async def get_statistics(current_user: User = Depends(get_statistics_user)):
    ds = get_data_service(current_user.id)
    return calculate_statistics(ds.travels, ds.flights, ds.car_trips, ds.other_transports, ds.expense_items, ds.photos)


@router.get("/airports")
async def get_airport_statistics(current_user: User = Depends(get_statistics_user)):
    return calculate_airport_statistics(get_data_service(current_user.id).flights)


@router.get("/transport")
async def get_transport_statistics(current_user: User = Depends(get_statistics_user)):
    ds = get_data_service(current_user.id)
    return calculate_transport_statistics(ds.flights, ds.car_trips, ds.other_transports)
