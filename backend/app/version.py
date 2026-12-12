"""The version of the whole app, kept in the VERSION file of the repository."""
from .config import settings


def _find() -> str:
    for folder in (settings.code_path, settings.code_path.parent):
        if (folder / "VERSION").is_file():
            return (folder / "VERSION").read_text().strip()
    return "0.0.0"


VERSION = _find()
