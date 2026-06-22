from pathlib import Path
from typing import Optional, List

from ..config import settings


_PREFIXES = ("./assets/images/", "assets/images/", "./assets\\images\\", "assets\\images\\")
_3D_PREFIXES = ("./assets/3d/", "assets/3d/", "./assets\\3d\\", "assets\\3d\\")


def rewrite_path(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return raw
    normalized = raw.replace("\\", "/")
    for prefix in _PREFIXES:
        prefix_norm = prefix.replace("\\", "/")
        if normalized.startswith(prefix_norm):
            rel = normalized[len(prefix_norm):]
            return f"/api/images/{rel}"
    return raw


def rewrite_model3d_path(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return raw
    normalized = raw.replace("\\", "/")
    for prefix in _3D_PREFIXES:
        prefix_norm = prefix.replace("\\", "/")
        if normalized.startswith(prefix_norm):
            rel = normalized[len(prefix_norm):]
            return f"/api/models3d/{rel}"
    return raw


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
    candidate = (settings.images_path / rel_path).resolve()
    try:
        candidate.relative_to(settings.images_path.resolve())
    except ValueError:
        return False
    return candidate.exists() and candidate.is_file()


def ensure_thumbnail(image_path: Optional[str], thumbnail_path: Optional[str] = None, size: int = 720) -> Optional[str]:
    """Return an API path to an existing thumbnail, generating one when needed."""
    image_rel = _asset_relative_path(image_path)
    if not _is_existing_image(image_rel):
        thumbnail_rel = _asset_relative_path(thumbnail_path)
        if _is_existing_image(thumbnail_rel):
            return rewrite_path(thumbnail_path)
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
            thumbnail_rel = _asset_relative_path(thumbnail_path)
            if _is_existing_image(thumbnail_rel):
                return rewrite_path(thumbnail_path)
            return rewrite_path(image_path)

    return f"/api/images/{target_rel.as_posix()}"
