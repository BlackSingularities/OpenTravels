"""Thumbnails of PDF files: the first page, rendered once and kept in
`<data>/cache/pdf-thumbs`, named by the file's path and modification time."""
import hashlib
import logging
import os
import threading
from pathlib import Path
from typing import Optional
from urllib.parse import unquote

import pypdfium2 as pdfium

from ..config import settings

logger = logging.getLogger(__name__)

WIDTH = 360
MAX_HEIGHT = 1200
_lock = threading.Lock()  # PDFium is not thread-safe


def _source(url_path: str) -> Optional[Path]:
    roots = (
        ("/api/images/", settings.images_path),
        ("/api/tickets/", settings.data_path / "data" / "tickets"),
    )
    for prefix, root in roots:
        if not url_path.startswith(prefix):
            continue
        base = Path(root).resolve()
        rel = url_path[len(prefix):]
        for candidate in (rel, unquote(rel)):
            file = (base / candidate).resolve()
            if file.is_relative_to(base) and file.suffix.lower() == ".pdf" and file.is_file():
                return file
    return None


def thumbnail(url_path: str) -> Optional[Path]:
    """The WebP file for a PDF's media path, or None when there is nothing to
    show (no such file, damaged or password-protected PDF)."""
    source = _source(url_path)
    if source is None:
        return None
    key = hashlib.sha256(f"{source}\n{source.stat().st_mtime_ns}\n{WIDTH}".encode()).hexdigest()[:32]
    target = settings.data_path / "cache" / "pdf-thumbs" / f"{key}.webp"
    if target.exists():
        return target
    with _lock:
        if target.exists():
            return target
        try:
            image = _render(source)
        except Exception as exc:  # pdfium raises its own error for damaged and locked files
            logger.info("No PDF thumbnail for %s: %s", source.name, exc)
            return None
        target.parent.mkdir(parents=True, exist_ok=True)
        part = target.with_suffix(".part")
        image.save(part, "WEBP", quality=80)
        os.replace(part, target)
    return target


def _render(source: Path):
    doc = pdfium.PdfDocument(source)
    try:
        page = doc[0]
        width, height = page.get_size()
        scale = min(WIDTH / width, MAX_HEIGHT / height)
        return page.render(scale=scale).to_pil().convert("RGB")
    finally:
        doc.close()
