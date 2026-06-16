from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .config import settings
from .auth.router import router as auth_router
from .api.travels import router as travels_router
from .api.photos import router as photos_router
from .api.transport import router as transport_router
from .api.souvenirs import router as souvenirs_router
from .api.expenses import router as expenses_router
from .api.accommodations import router as accommodations_router
from .api.places import router as places_router
from .api.statistics import router as statistics_router
from .api.map import router as map_router
from .api.exchange_rates import router as exchange_rates_router
from .api.weather import router as weather_router

app = FastAPI(title="Podróżownik API", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve images
images_path = settings.images_path
if images_path.exists():
    app.mount("/api/images", StaticFiles(directory=str(images_path)), name="images")

# Serve ticket PDFs
tickets_path = settings.data_path / "data" / "tickets"
if tickets_path.exists():
    app.mount("/api/tickets", StaticFiles(directory=str(tickets_path)), name="tickets")

# Routers
app.include_router(auth_router)
app.include_router(travels_router)
app.include_router(photos_router)
app.include_router(transport_router)
app.include_router(souvenirs_router)
app.include_router(expenses_router)
app.include_router(accommodations_router)
app.include_router(places_router)
app.include_router(statistics_router)
app.include_router(map_router)
app.include_router(exchange_rates_router)
app.include_router(weather_router)


@app.on_event("startup")
async def startup():
    from .services.data_loader import get_data_loader
    get_data_loader()


@app.get("/api/health")
async def health():
    return {"status": "ok"}
