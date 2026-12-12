"""Travel documents of the signed-in person. Files are served only with the
session or device key, never through signed links."""
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from pydantic import BaseModel

from ..dependencies import get_current_user
from ..services import document_service as documents
from ..services.user_service import User

router = APIRouter(prefix="/api/documents", tags=["documents"])


class DocumentBody(BaseModel):
    name: str
    kind: str = "other"
    status: str = "have"
    holder: str = ""
    number: str = ""
    country: str = ""
    issued: str = ""
    expires: str = ""
    due: str = ""
    notes: str = ""
    shared: bool = False


def _run(action, *args):
    try:
        return action(*args)
    except documents.DocumentError as exc:
        raise HTTPException(400, str(exc))
    except LookupError:
        raise HTTPException(404, "Nie ma takiego dokumentu")


@router.get("")
def list_documents(user: User = Depends(get_current_user)):
    return documents.list_for(user.id)


@router.post("")
def create(body: DocumentBody, user: User = Depends(get_current_user)):
    return {"id": _run(documents.save, user.id, body.model_dump())}


@router.put("/{document_id}")
def update(document_id: str, body: DocumentBody, user: User = Depends(get_current_user)):
    return {"id": _run(documents.save, user.id, body.model_dump(), document_id)}


@router.delete("/{document_id}")
def delete(document_id: str, user: User = Depends(get_current_user)):
    _run(documents.remove, user.id, document_id)
    return {"ok": True}


@router.post("/{document_id}/files")
async def upload(document_id: str, file: UploadFile = File(...), user: User = Depends(get_current_user)):
    from .editor import _check_document
    content = await file.read()
    _check_document(file, content)
    _run(documents.add_file, user.id, document_id, file.filename or "plik", content)
    return {"ok": True}


@router.get("/{document_id}/files/{file_id}")
def download(document_id: str, file_id: str, user: User = Depends(get_current_user)):
    content, name, mime = _run(documents.read_file, user.id, document_id, file_id)
    return Response(content, media_type=mime, headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}", "Cache-Control": "no-store"})


@router.delete("/{document_id}/files/{file_id}")
def delete_file(document_id: str, file_id: str, user: User = Depends(get_current_user)):
    _run(documents.remove_file, user.id, document_id, file_id)
    return {"ok": True}
