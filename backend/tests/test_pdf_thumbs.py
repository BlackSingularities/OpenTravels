from urllib.parse import parse_qs, urlsplit

import pypdfium2 as pdfium
import pytest

from app.config import settings
from app.services.media_security import sign_media_url

FOLDER = "/api/images/uploads/1/tickets/"


def _params(path):
    query = parse_qs(urlsplit(sign_media_url(path)).query)
    return {"path": path, "expires": query["expires"][0], "sig": query["sig"][0]}


@pytest.fixture
def ticket():
    folder = settings.images_path / "uploads" / "1" / "tickets"
    folder.mkdir(parents=True, exist_ok=True)
    doc = pdfium.PdfDocument.new()
    doc.new_page(595, 842)
    file = folder / "2fa10618d3fa_Bilet Łódź + Ada.pdf"
    doc.save(str(file))
    return FOLDER + file.name


def test_signed_pdf_has_a_thumbnail(client, ticket):
    r = client.get("/api/pdf-thumb", params=_params(ticket))
    assert r.status_code == 200
    assert r.headers["content-type"] == "image/webp"
    assert r.content[8:12] == b"WEBP"


def test_signature_of_another_file_is_refused(client, ticket):
    params = _params(FOLDER + "other.pdf") | {"path": ticket}
    assert client.get("/api/pdf-thumb", params=params).status_code == 403
    assert client.get("/api/pdf-thumb", params={"path": ticket}).status_code == 403


def test_damaged_missing_and_foreign_files_have_none(client, ticket):
    (settings.images_path / "uploads" / "1" / "tickets" / "bad.pdf").write_bytes(b"not a pdf")
    for path in (FOLDER + "bad.pdf", FOLDER + "missing.pdf", "/api/images/../../data/travels.db"):
        assert client.get("/api/pdf-thumb", params=_params(path)).status_code == 404
