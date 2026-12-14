import logging
import sys
from pydantic import field_validator
from pydantic_settings import BaseSettings
from pathlib import Path
from typing import List, Optional

from .secret_key import load_or_create

logger = logging.getLogger(__name__)

_BACKEND_DIR = Path(__file__).parent.parent
_PROJECT_DIR = _BACKEND_DIR.parent

_WEAK_SECRETS = {
    "change-me-in-production-min-32-chars-long",
    "travels-super-secret-jwt-key-min-32-chars-ok",
    "podrozownik-2-super-secret-jwt-key-min-32-chars",
}


class Settings(BaseSettings):
    # Empty: a random key is generated on the first start and kept in
    # <data_path>/data/secret.key.
    jwt_secret: str = ""
    jwt_algorithm: str = "HS256"
    jwt_expire_hours: int = 168  # 7 days
    # Everything the app stores: data/ (database, tickets) and assets/ (images, GPX, 3D models).
    data_path: Path = _BACKEND_DIR
    # Only needed when the web app is served from a different origin than the API.
    cors_origins: List[str] = ["http://localhost:5173", "http://localhost:3000"]
    # Public address of this instance, used in links sent by e-mail.
    app_base_url: str = "http://localhost:8080"
    # URL prefix the web app lives under, e.g. "/travels/" behind a shared proxy.
    base_path: str = "/"
    # Built web app (the Docker image sets it); without it only the API is served.
    frontend_dir: Optional[Path] = None
    sentry_dsn: str = ""

    # Photo library on the NAS. The share is mounted into the container
    # read-only; every folder the user points at must resolve inside one of
    # these roots, so a stray path can never read the rest of the filesystem.
    library_roots: List[Path] = [Path("/library")]
    # Disk budget (MB) for NAS thumbnails kept in <data_path>/cache/nas-thumbs,
    # so a tile seen once never reads the original off the NAS again; the least
    # recently used ones go first. 0 keeps them in RAM only.
    library_thumb_cache_mb: int = 400

    # Route finder (car / train / metro). Defaults to the public BRouter instance
    # so it works out of the box; point BROUTER_URL at a self-hosted BRouter
    # (e.g. http://brouter:17777/brouter) for unlimited and long-distance routes.
    brouter_url: str = "https://brouter.de/brouter"
    # Seconds to wait for a routing response before giving up.
    brouter_timeout: int = 30

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8"}

    def validate_secrets(self) -> None:
        if self.jwt_secret in _WEAK_SECRETS or len(self.jwt_secret) < 32:
            logger.critical(
                "FATAL: JWT_SECRET is weak or default. "
                "Generate a strong secret: python3 -c \"import secrets; print(secrets.token_hex(32))\""
            )
            sys.exit(1)

    @field_validator("base_path")
    @classmethod
    def _normalise_base_path(cls, value: str) -> str:
        inner = value.strip().strip("/")
        return f"/{inner}/" if inner else "/"

    @field_validator("app_base_url")
    @classmethod
    def _strip_trailing_slash(cls, value: str) -> str:
        return value.strip().rstrip("/")

    @property
    def code_path(self) -> Path:
        """Where the code and its migrations live, independent of the data."""
        return _BACKEND_DIR

    @property
    def db_path(self) -> Path:
        return self.data_path / "data" / "travels.db"

    @property
    def images_path(self) -> Path:
        # Checkouts run without DATA_PATH keep images in the project directory.
        base = _PROJECT_DIR if self.data_path == _BACKEND_DIR else self.data_path
        return base / "assets" / "images"


# How the server introduces itself to public services (Nominatim, Open-Meteo, Wikipedia...).
USER_AGENT = "OpenTravels (self-hosted travel journal)"

settings = Settings()
if not settings.jwt_secret:
    settings.jwt_secret = load_or_create(settings.data_path / "data" / "secret.key")
