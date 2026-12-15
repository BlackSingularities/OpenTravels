import asyncio
import logging
import tempfile
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from . import i18n, modules
from .config import settings
from .services.media_security import is_media_path, verify_media_signature

if settings.sentry_dsn:
    import sentry_sdk
    from sentry_sdk.integrations.fastapi import FastApiIntegration
    sentry_sdk.init(dsn=settings.sentry_dsn, integrations=[FastApiIntegration()], traces_sample_rate=0.1)
from .auth.router import router as auth_router
from .api.travels import router as travels_router
from .api.photos import router as photos_router
from .api.transport import router as transport_router
from .api.expenses import router as expenses_router
from .api.expense_items import router as expense_items_router
from .api.accommodations import router as accommodations_router
from .api.statistics import router as statistics_router
from .api.map import router as map_router
from .api.weather import router as weather_router
from .api.admin import router as admin_router
from .api.app_settings import router as settings_router
from .api.editor import router as editor_router
from .api.ai import router as ai_router
from .api.planner import router as planner_router
from .api.routing import router as routing_router
from .api.bulk import router as bulk_router
from .api.geocode import router as geocode_router
from .api.setup import router as setup_router
from .api.legacy_android import router as legacy_android_router
from .api.app_release import router as app_release_router
from .api.devices import router as devices_router
from .api.pool import router as pool_router
from .api.assistant import router as assistant_router
from .api.mailbox import router as mailbox_router
from .api.reminders import router as reminders_router
from .api.documents import router as documents_router
from .api.pdf_thumbs import router as pdf_thumbs_router
from .api.recorder import router as recorder_router
from .api.library import router as library_router
from .api.transfer import router as transfer_router
from .api.updates import router as updates_router

# ---------------------------------------------------------------------------
# Logging
# ---------------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("travels")

# ---------------------------------------------------------------------------
# Rate limiter (global instance — imported by auth router)
# ---------------------------------------------------------------------------
limiter = Limiter(key_func=get_remote_address)

# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------
app = FastAPI(title="OpenTravels API", version="2.0.0")

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Compresses JSON responses (map/world, travels list, statistics can run into
# the hundreds of KB with GPS coordinate arrays) — nothing upstream of this
# container currently gzips API responses.
app.add_middleware(GZipMiddleware, minimum_size=1024)


# ---------------------------------------------------------------------------
# Switched-off modules do not exist
# ---------------------------------------------------------------------------
@app.middleware("http")
async def hide_inactive_modules(request: Request, call_next):
    if request.url.path.startswith("/api/") and modules.blocked_by(request.url.path):
        return JSONResponse(status_code=404, content={"detail": "Not Found"})
    return await call_next(request)


# ---------------------------------------------------------------------------
# Security headers
# ---------------------------------------------------------------------------
@app.middleware("http")
async def security_headers(request: Request, call_next):
    if is_media_path(request.url.path) and not verify_media_signature(
        request.url.path,
        request.query_params.get("expires"),
        request.query_params.get("sig"),
    ):
        return JSONResponse(status_code=403, content={"detail": "Media URL wygasł lub jest nieprawidłowy"})
    i18n.language.set(i18n.requested(request.headers.get("accept-language")))
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if not request.url.path.startswith("/api"):
        # The web shell loads map tiles and the 3D viewer from other hosts.
        return response
    response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data: blob: https:; font-src 'self' data:; "
        "connect-src 'self' https:; worker-src 'self' blob:; object-src 'none'; "
        "base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
    )
    if request.url.path.startswith(("/api/auth", "/api/settings", "/api/admin")):
        response.headers["Cache-Control"] = "no-store"
    return response


# ---------------------------------------------------------------------------
# Global exception handler — never leak stack traces to client
# ---------------------------------------------------------------------------
@app.exception_handler(HTTPException)
async def translated_http_exception(request: Request, exc: HTTPException):
    if isinstance(exc.detail, str):
        exc.detail = i18n.translate(exc.detail)
    return await http_exception_handler(request, exc)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error("Unhandled exception on %s %s: %s", request.method, request.url.path, exc, exc_info=True)
    return JSONResponse(status_code=500, content={"detail": "Wystąpił błąd serwera. Spróbuj ponownie."})


# ---------------------------------------------------------------------------
# Static files
# ---------------------------------------------------------------------------
images_path = settings.images_path
images_path.mkdir(parents=True, exist_ok=True)
(images_path / "uploads").mkdir(parents=True, exist_ok=True)
app.mount("/api/images", StaticFiles(directory=str(images_path)), name="images")

tickets_path = settings.data_path / "data" / "tickets"
if tickets_path.exists():
    app.mount("/api/tickets", StaticFiles(directory=str(tickets_path)), name="tickets")

models3d_legacy = settings.data_path / "data" / "models3d"
models3d_uploads = settings.data_path / "assets" / "models3d"
models3d_uploads.mkdir(parents=True, exist_ok=True)
(models3d_uploads / "uploads").mkdir(parents=True, exist_ok=True)
if models3d_legacy.exists():
    app.mount("/api/models3d/legacy", StaticFiles(directory=str(models3d_legacy)), name="models3d_legacy")
app.mount("/api/models3d", StaticFiles(directory=str(models3d_uploads)), name="models3d")

gpx_path = settings.data_path / "assets" / "gpx"
gpx_path.mkdir(parents=True, exist_ok=True)
(gpx_path / "uploads").mkdir(parents=True, exist_ok=True)
app.mount("/api/gpx", StaticFiles(directory=str(gpx_path)), name="gpx")

brouter_path = settings.data_path / "data" / "brouter"
if brouter_path.exists():
    app.mount("/api/brouter", StaticFiles(directory=str(brouter_path)), name="brouter")

# ---------------------------------------------------------------------------
# Routers
# ---------------------------------------------------------------------------
app.include_router(auth_router)
app.include_router(travels_router)
app.include_router(photos_router)
app.include_router(transport_router)
app.include_router(expenses_router)
app.include_router(expense_items_router)
app.include_router(accommodations_router)
app.include_router(statistics_router)
app.include_router(map_router)
app.include_router(weather_router)
app.include_router(admin_router)
app.include_router(settings_router)
app.include_router(editor_router)
app.include_router(ai_router)
app.include_router(planner_router)
app.include_router(routing_router)
app.include_router(bulk_router)
app.include_router(geocode_router)
app.include_router(setup_router)
app.include_router(legacy_android_router)
app.include_router(app_release_router)
app.include_router(devices_router)
app.include_router(pool_router)
app.include_router(assistant_router)
app.include_router(mailbox_router)
app.include_router(reminders_router)
app.include_router(pdf_thumbs_router)
app.include_router(documents_router)
app.include_router(recorder_router)
app.include_router(library_router)
app.include_router(transfer_router)
app.include_router(updates_router)


# ---------------------------------------------------------------------------
# Startup
# ---------------------------------------------------------------------------
@app.on_event("startup")
async def startup():
    from .database import init_db
    settings.validate_secrets()
    from .services.currency_service import currency_service
    # Load the persistent quote cache before migrations/backfills so existing
    # records can be converted without unnecessary network calls.
    currency_service.load_from_disk()
    init_db()
    from . import instance
    instance.forget_cache()
    # NAS library: rows left behind by a folder removed mid-scan (or a scan cut
    # off by a restart of the container) are dropped; the NAS is not touched.
    from .services import library_service
    library_service.purge_orphans()
    from .services.user_service import encrypt_legacy_sensitive_settings
    encrypt_legacy_sensitive_settings()
    # Canonicalize the data model (idempotent — English keys/slugs, [lat,lng]
    # coordinates, GPX-derived distance/endpoints). Safe to run on every startup;
    # a fresh deploy migrates prod once, later restarts are no-ops.
    try:
        import importlib.util
        _mig_path = settings.code_path / "migrations" / "canonical_model.py"
        _spec = importlib.util.spec_from_file_location("canonical_model", _mig_path)
        _mod = importlib.util.module_from_spec(_spec)
        _spec.loader.exec_module(_mod)
        _mod.run(str(settings.db_path), apply=True)
    except Exception as e:
        logger.warning("Canonical migration warning: %s", e)
    # Merge activities (travels.timeline) + purchases (souvenirs) into the unified
    # "expenses" table. Idempotent (INSERT OR IGNORE) — safe on every startup.
    try:
        import importlib.util
        _mig2_path = settings.code_path / "migrations" / "merge_activities_purchases.py"
        _spec2 = importlib.util.spec_from_file_location("merge_activities_purchases", _mig2_path)
        _mod2 = importlib.util.module_from_spec(_spec2)
        _spec2.loader.exec_module(_mod2)
        _mod2.run(str(settings.db_path), apply=True)
    except Exception as e:
        logger.warning("Activities/purchases merge migration warning: %s", e)
    # Persist amountPln + the exact NBP quote on legacy records once. Later
    # reads and aggregations use those stored values and make no API request.
    try:
        from .services.currency_backfill import backfill_currency_conversions
        backfill_currency_conversions()
    except Exception as e:
        logger.warning("Currency conversion backfill warning: %s", e)
    asyncio.create_task(_media_cleanup_loop())
    from .services import backup_service, library_service, mailbox_service, reminder_service, update_service
    asyncio.create_task(backup_service.loop())
    asyncio.create_task(mailbox_service.loop())
    asyncio.create_task(reminder_service.loop())
    asyncio.create_task(library_service.loop())
    asyncio.create_task(update_service.loop())
    logger.info("Travels API started")


# Twice a day: sweep assets/images/uploads for files no longer referenced by
# any record (photos removed from the gallery, replaced covers, etc.) plus
# orphaned thumbnail-cache entries, so nobody has to run this from the admin
# panel by hand. Deletion re-checks "still unreferenced" at the moment each
# file is removed (see media_service.delete_unused), so this can't race a
# fresh upload/edit into being wrongly deleted.
_MEDIA_CLEANUP_INTERVAL_SECONDS = 12 * 60 * 60


async def _media_cleanup_loop() -> None:
    from .services import media_service, pool_service
    # Give the app a few minutes to finish booting/serving initial traffic
    # before the first sweep, rather than competing with startup migrations.
    await asyncio.sleep(300)
    while True:
        try:
            pool_service.purge()
            result = media_service.run_scheduled_cleanup()
            logger.info(
                "Scheduled media cleanup: removed %d unused file(s), %d orphan thumbnail(s)",
                len(result["unusedDeleted"]), len(result["orphanThumbnailsDeleted"]),
            )
        except Exception as e:
            logger.warning("Scheduled media cleanup failed: %s", e)
        await asyncio.sleep(_MEDIA_CLEANUP_INTERVAL_SECONDS)


@app.get("/api/health")
async def health():
    return {"status": "ok"}


@app.get("/api/health/ready")
async def health_ready():
    from .database import get_connection
    try:
        conn = get_connection()
        conn.execute("SELECT 1").fetchone()
        conn.close()
        return {"status": "ready", "db": "ok"}
    except Exception as e:
        logger.error("Health check DB failed: %s", e)
        return JSONResponse(status_code=503, content={"status": "unavailable", "db": "error"})


# ---------------------------------------------------------------------------
# Web app (must stay last: it answers every path the API does not)
# ---------------------------------------------------------------------------
from .frontend import BasePathMiddleware, mount_frontend  # noqa: E402

app.add_middleware(BasePathMiddleware, base_path=settings.base_path)
if settings.frontend_dir:
    mount_frontend(app, settings.frontend_dir, Path(tempfile.gettempdir()) / "web", settings.base_path)
