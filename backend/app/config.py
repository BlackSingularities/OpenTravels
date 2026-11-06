import logging
import sys
from pydantic_settings import BaseSettings
from pathlib import Path
from typing import List
import json

logger = logging.getLogger(__name__)

_BACKEND_DIR = Path(__file__).parent.parent
_PROJECT_DIR = _BACKEND_DIR.parent

_WEAK_SECRETS = {
    "change-me-in-production-min-32-chars-long",
    "travels-super-secret-jwt-key-min-32-chars-ok",
    "podrozownik-2-super-secret-jwt-key-min-32-chars",
}


class Settings(BaseSettings):
    jwt_secret: str = "change-me-in-production-min-32-chars-long"
    jwt_algorithm: str = "HS256"
    jwt_expire_hours: int = 168  # 7 days
    data_path: Path = _BACKEND_DIR
    # Production: set CORS_ORIGINS=["https://yourdomain.com"] in .env — never leave localhost here
    cors_origins: List[str] = ["http://localhost:5173", "http://localhost:3000"]
    # Production: set APP_BASE_URL=https://yourdomain.com/travels in .env
    app_base_url: str = "http://localhost:8080"
    sentry_dsn: str = ""

    # Photo library on the NAS. The share is mounted into the container
    # read-only; every folder the user points at must resolve inside one of
    # these roots, so a stray path can never read the rest of the filesystem.
    library_roots: List[Path] = [Path("/library")]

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

    @property
    def db_path(self) -> Path:
        return self.data_path / "data" / "travels.db"

    @property
    def images_path(self) -> Path:
        return _PROJECT_DIR / "assets" / "images"

    @property
    def library_thumbs_path(self) -> Path:
        """Where thumbnails of linked NAS files are cached.

        The originals are never copied — only these small previews, so the
        gallery does not have to pull full frames off the NAS on every scroll.
        """
        return self.data_path / "assets" / "library_thumbs"


settings = Settings()
