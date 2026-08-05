from pathlib import Path
from typing import Optional, List
from functools import lru_cache

from ..config import settings
from .media_security import sign_media_url


_PREFIXES = ("./assets/images/", "assets/images/", "./assets\\images\\", "assets\\images\\")
_3D_PREFIXES = ("./assets/3d/", "assets/3d/", "./assets\\3d\\", "assets\\3d\\")


def rewrite_path(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return raw
    normalized = raw.replace("\\", "/")
    if normalized.startswith("/api/images/"):
        resolved = _resolve_existing_image_rel(normalized[len("/api/images/"):])
        return sign_media_url(f"/api/images/{resolved}" if resolved else raw)
    for prefix in _PREFIXES:
        prefix_norm = prefix.replace("\\", "/")
        if normalized.startswith(prefix_norm):
            rel = normalized[len(prefix_norm):]
            resolved = _resolve_existing_image_rel(rel)
            if resolved:
                rel = resolved
            return sign_media_url(f"/api/images/{rel}")
    return sign_media_url(raw)


def rewrite_model3d_path(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return raw
    normalized = raw.replace("\\", "/")
    for prefix in _3D_PREFIXES:
        prefix_norm = prefix.replace("\\", "/")
        if normalized.startswith(prefix_norm):
            rel = normalized[len(prefix_norm):]
            return sign_media_url(f"/api/models3d/{rel}")
    return sign_media_url(raw)


def rewrite_paths(paths: List[Optional[str]]) -> List[Optional[str]]:
    return [rewrite_path(p) for p in paths]


def _asset_relative_path(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    normalized = raw.replace("\\", "/")
    api_prefix = "/api/images/"
    if normalized.startswith(api_prefix):
        return normalized[len(api_prefix):]
    for prefix in _PREFIXES:
        prefix_norm = prefix.replace("\\", "/")
        if normalized.startswith(prefix_norm):
            return normalized[len(prefix_norm):]
    marker = "assets/images/"
    marker_pos = normalized.find(marker)
    if marker_pos != -1:
        return normalized[marker_pos + len(marker):]
    return None


def _is_existing_image(rel_path: Optional[str]) -> bool:
    if not rel_path:
        return False
    candidate = _safe_image_candidate(rel_path)
    if not candidate:
        return False
    return candidate.exists() and candidate.is_file()


def _safe_image_candidate(rel_path: str) -> Optional[Path]:
    candidate = (settings.images_path / rel_path).resolve()
    try:
        candidate.relative_to(settings.images_path.resolve())
    except ValueError:
        return None
    return candidate


@lru_cache(maxsize=4096)
def _resolve_existing_image_rel(rel_path: Optional[str]) -> Optional[str]:
    if not rel_path:
        return None

    normalized = rel_path.replace("\\", "/").lstrip("/")
    candidate = _safe_image_candidate(normalized)
    if candidate and candidate.exists() and candidate.is_file():
        return normalized

    rel = Path(normalized)
    parent = _safe_image_candidate(rel.parent.as_posix())
    if parent and parent.exists() and parent.is_dir():
        wanted = rel.name.lower()
        for child in parent.iterdir():
            if child.is_file() and child.name.lower() == wanted:
                return child.relative_to(settings.images_path).as_posix()

    parts = rel.parts
    if len(parts) >= 3 and parts[0] == "travels":
        travel_root = _safe_image_candidate(Path(*parts[:2]).as_posix())
        if travel_root and travel_root.exists() and travel_root.is_dir():
            wanted = rel.name.lower()
            matches = [p for p in travel_root.rglob("*") if p.is_file() and p.name.lower() == wanted]
            if len(matches) == 1:
                return matches[0].relative_to(settings.images_path).as_posix()

    return None


def ensure_thumbnail(image_path: Optional[str], thumbnail_path: Optional[str] = None, size: int = 720) -> Optional[str]:
    """Return an API path to an existing thumbnail, generating one when needed."""
    image_rel = _resolve_existing_image_rel(_asset_relative_path(image_path))
    if not _is_existing_image(image_rel):
        thumbnail_rel = _resolve_existing_image_rel(_asset_relative_path(thumbnail_path))
        if _is_existing_image(thumbnail_rel):
            return sign_media_url(f"/api/images/{thumbnail_rel}")
        return rewrite_path(thumbnail_path) or rewrite_path(image_path)

    source = (settings.images_path / image_rel).resolve()
    stem = Path(image_rel).with_suffix("")
    target_rel = Path(".thumbnails") / f"{stem.as_posix()}.webp"
    target = (settings.images_path / target_rel).resolve()

    try:
        target.relative_to(settings.images_path.resolve())
    except ValueError:
        return rewrite_path(image_path)

    if not target.exists():
        try:
            from PIL import Image, ImageOps

            target.parent.mkdir(parents=True, exist_ok=True)
            with Image.open(source) as img:
                img = ImageOps.exif_transpose(img)
                img.thumbnail((size, size), Image.Resampling.LANCZOS)
                if img.mode not in ("RGB", "L"):
                    img = img.convert("RGB")
                img.save(target, "WEBP", quality=84, method=6)
        except Exception:
            thumbnail_rel = _resolve_existing_image_rel(_asset_relative_path(thumbnail_path))
            if _is_existing_image(thumbnail_rel):
                return sign_media_url(f"/api/images/{thumbnail_rel}")
            return rewrite_path(image_path)

    return sign_media_url(f"/api/images/{target_rel.as_posix()}")
