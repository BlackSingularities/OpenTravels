"""First page of a stored PDF (ticket, attachment) as a small picture."""
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from ..services import pdf_thumb_service
from ..services.media_security import verify_media_signature

router = APIRouter(prefix="/api/pdf-thumb", tags=["media"])


@router.get("")
def pdf_thumb(path: str, expires: str = "", sig: str = ""):
    """`path`, `expires` and `sig` are those of the PDF's own signed URL: whoever
    may open the file may see its thumbnail (an `<img>` sends no session)."""
    if not verify_media_signature(path, expires, sig):
        raise HTTPException(403, "Media URL wygasł lub jest nieprawidłowy")
    thumb = pdf_thumb_service.thumbnail(path)
    if thumb is None:
        raise HTTPException(404, "Not Found")
    return FileResponse(thumb, media_type="image/webp", headers={"Cache-Control": "private, max-age=86400"})
