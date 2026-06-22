from pydantic_settings import BaseSettings
from pathlib import Path
from typing import List
import json


_BACKEND_DIR = Path(__file__).parent.parent
_PROJECT_DIR = _BACKEND_DIR.parent


class Settings(BaseSettings):
    jwt_secret: str = "change-me-in-production-min-32-chars-long"
    jwt_algorithm: str = "HS256"
    jwt_expire_hours: int = 168  # 7 days
    data_path: Path = _BACKEND_DIR
    cors_origins: List[str] = ["http://localhost:5173", "http://localhost:3000"]
    app_base_url: str = "http://localhost:8080"

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8"}

    @property
    def db_path(self) -> Path:
        return _BACKEND_DIR / "data" / "travels.db"

    @property
    def images_path(self) -> Path:
        return _PROJECT_DIR / "assets" / "images"


settings = Settings()
