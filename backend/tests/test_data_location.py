import re
from pathlib import Path

from app.config import settings
from app.services import geocoding_service

APP = Path(__file__).resolve().parent.parent / "app"
# These only read files shipped with the code.
CODE_ONLY = {"config.py", "app_schema.py"}


def test_geocode_cache_is_kept_with_the_data():
    assert geocoding_service._CACHE_FILE == settings.data_path / "data" / "geocode_cache.json"


def test_no_module_derives_a_path_from_the_code_location():
    """Files written next to the code vanish with the container."""
    offenders = [p.name for p in APP.rglob("*.py")
                 if p.name not in CODE_ONLY and re.search(r"__file__", p.read_text(encoding="utf-8"))]
    assert offenders == []
