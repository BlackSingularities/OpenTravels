from fastapi import APIRouter, Depends

from ..dependencies import get_current_user
from ..services.data_loader import get_data_loader
from ..services.statistics_service import calculate_statistics, calculate_airport_statistics

router = APIRouter(prefix="/api/statistics", tags=["statistics"])


@router.get("")
async def get_statistics(_: str = Depends(get_current_user)):
    loader = get_data_loader()
    return calculate_statistics(
        loader.travels,
        loader.flights,
        loader.car_trips,
        loader.other_transports,
        loader.souvenirs,
        loader.photos,
    )


@router.get("/airports")
async def get_airport_statistics(_: str = Depends(get_current_user)):
    loader = get_data_loader()
    return calculate_airport_statistics(loader.flights)
