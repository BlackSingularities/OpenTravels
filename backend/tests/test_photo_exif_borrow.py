"""An upload shrunk before EXIF was kept borrows its parameters from the NAS original."""
from app.services import photo_exif_service as ex


def test_upload_without_exif_takes_the_originals_parameters_but_keeps_its_file():
    upload = {"available": True, "file": {"name": "a_x.jpg", "width": 2250, "jpegQuality": 80},
              "camera": {"model": "SM-G998B"}}
    nas = {"available": True, "file": {"name": "x.jpg", "width": 4000},
           "camera": {"model": "SM-G998B", "make": "samsung", "lens": "Wide"},
           "exposure": {"fNumber": 2.2, "metering": "Matrycowy", "flash": {"fired": False}},
           "time": {"original": "2026-08-01T18:23:17", "offset": "-04:00"}}
    assert ex.lacks_exif(upload)
    out = ex.borrow(upload, nas, "x.jpg")
    assert out["file"] == upload["file"]
    assert out["camera"] == {"model": "SM-G998B", "make": "samsung", "lens": "Wide"}
    assert out["exposure"]["metering"] == "Matrycowy"
    assert out["time"]["offset"] == "-04:00"
    assert out["borrowedFrom"] == "x.jpg"
    assert not ex.lacks_exif(out)


def test_nothing_new_is_not_marked_as_borrowed():
    meta = {"available": True, "camera": {"model": "A"}}
    out = ex.borrow(meta, {"camera": {"model": "B"}}, "x.jpg")
    assert out["camera"] == {"model": "A"} and "borrowedFrom" not in out
