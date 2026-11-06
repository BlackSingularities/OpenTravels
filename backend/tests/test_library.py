"""NAS photo library: path dates, folder safety, scanning and travel matching."""

import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.services import library_service as lib


# ── helpers ───────────────────────────────────────────────────────────────────

def _png(path: Path) -> None:
    from PIL import Image

    path.parent.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", (12, 8), (120, 60, 30)).save(path, "JPEG")


def _wait_for_scan(uid: int, timeout: float = 20.0) -> dict:
    deadline = time.time() + timeout
    while time.time() < deadline:
        state = lib.scan_state(uid)
        if not state.get("running"):
            return state
        time.sleep(0.05)
    raise AssertionError("Skanowanie biblioteki nie zakończyło się w czasie")


@pytest.fixture
def uid(client: TestClient, admin_token: str) -> int:
    """The account the library is indexed for, wiped clean before each test."""
    headers = {"Authorization": f"Bearer {admin_token}"}
    me = client.get("/api/auth/me", headers=headers).json()["id"]
    for folder in lib.list_folders(me):
        lib.remove_folder(me, folder["id"])
    return me


@pytest.fixture
def headers(admin_token: str) -> dict:
    return {"Authorization": f"Bearer {admin_token}"}


@pytest.fixture
def library_root(tmp_path_factory, monkeypatch):
    """A stand-in for the mounted NAS share, laid out the way the real one is."""
    root = tmp_path_factory.mktemp("nas")
    _png(root / "Fotografia" / "DJI Air 3" / "2024" / "07 - Lipiec" / "14" / "DJI_0001.JPG")
    _png(root / "Fotografia" / "DJI Air 3" / "2024" / "07 - Lipiec" / "14" / "DJI_0002.JPG")
    _png(root / "Fotografia" / "Sony A7III" / "2023" / "05 - Maj" / "02" / "DSC09000.jpg")
    # raw negative and a stray file — neither may end up in the index
    (root / "Fotografia" / "Sony A7III" / "2023" / "05 - Maj" / "02" / "DSC09000.arw").write_bytes(b"raw")
    (root / "Fotografia" / "notatka.txt").write_text("nie zdjęcie", encoding="utf-8")

    monkeypatch.setattr(settings, "library_roots", [root], raising=False)
    return root


# ── dates from the folder layout ──────────────────────────────────────────────

def test_date_from_path_reads_year_month_day():
    assert lib.date_from_path(["DJI Air 3", "2024", "07 - Lipiec", "14"], "DJI_0001.JPG") == "2024-07-14"


def test_date_from_path_falls_back_to_the_month():
    assert lib.date_from_path(["2024", "07 - Lipiec"], "IMG_1.jpg") == "2024-07-01"


def test_date_from_path_prefers_a_matching_filename_date():
    assert lib.date_from_path(["2025"], "PXL_20250913_101500.jpg") == "2025-09-13"


def test_date_from_path_ignores_a_filename_date_from_another_year():
    # A renamed copy must not drag the frame into the wrong year.
    assert lib.date_from_path(["2024", "07 - Lipiec", "14"], "scan_20190101.jpg") == "2024-07-14"


def test_date_from_path_gives_up_on_an_unstructured_folder():
    assert lib.date_from_path(["podróż kanada-usa"], "DSC01540.jpg") is None


# ── folder safety ─────────────────────────────────────────────────────────────

def test_folder_outside_the_roots_is_refused(uid: int, library_root, tmp_path):
    outside = tmp_path / "gdzie-indziej"
    outside.mkdir()
    with pytest.raises(ValueError):
        lib.add_folder(uid, str(outside))


def test_traversal_out_of_a_root_is_refused(uid: int, library_root):
    with pytest.raises(ValueError):
        lib.add_folder(uid, str(library_root / "Fotografia" / ".." / ".." / ".."))


def test_browse_lists_only_directories_under_the_root(library_root):
    listing = lib.browse(str(library_root / "Fotografia"))
    names = {e["name"] for e in listing["entries"]}
    assert names == {"DJI Air 3", "Sony A7III"}


# ── scanning ──────────────────────────────────────────────────────────────────

def test_scan_indexes_media_and_skips_raw(uid: int, library_root):
    lib.add_folder(uid, str(library_root / "Fotografia"), "Fotografia")
    lib.start_scan(uid)
    state = _wait_for_scan(uid)

    assert state.get("error") is None
    assert state["added"] == 3
    assert state["skippedRaw"] == 1

    items, total = lib.query_items(uid)
    assert total == 3
    by_name = {i["filename"]: i for i in items}
    assert by_name["DJI_0001.JPG"]["camera"] == "DJI Air 3"
    assert by_name["DJI_0001.JPG"]["date"].startswith("2024-07-14")
    assert by_name["DSC09000.jpg"]["date"].startswith("2023-05-02")
    # Nothing was copied — the row still points at the file on the share.
    assert lib.get_item(uid, by_name["DJI_0001.JPG"]["id"])["path"].endswith("DJI_0001.JPG")


def test_rescan_is_a_no_op_and_keeps_manual_coordinates(uid: int, library_root):
    lib.add_folder(uid, str(library_root / "Fotografia" / "DJI Air 3"), "Dron")
    lib.start_scan(uid)
    _wait_for_scan(uid)

    items, _ = lib.query_items(uid)
    target = items[0]
    assert target["coordinates"] is None  # the fixture frames carry no GPS

    lib.update_item(uid, target["id"], {"coordinates": [52.2297, 21.0122]})
    lib.start_scan(uid)
    second = _wait_for_scan(uid)

    assert second["added"] == 0 and second["updated"] == 0
    again = lib.get_item(uid, target["id"])
    assert again["coordinates"] == [52.2297, 21.0122]
    assert again["gpsSource"] == "manual"


def test_removing_a_folder_forgets_the_items_but_not_the_files(uid: int, library_root):
    folder = lib.add_folder(uid, str(library_root / "Fotografia" / "Sony A7III"), "Sony")
    lib.start_scan(uid)
    _wait_for_scan(uid)
    assert lib.query_items(uid)[1] == 1

    lib.remove_folder(uid, folder["id"])
    assert lib.query_items(uid)[1] == 0
    assert (library_root / "Fotografia" / "Sony A7III" / "2023" / "05 - Maj" / "02" / "DSC09000.jpg").is_file()


# ── matching to travels ───────────────────────────────────────────────────────

def test_items_attach_to_the_travel_that_covers_their_date(client: TestClient, headers: dict, uid: int, library_root):
    created = client.post(
        "/api/editor/travels",
        json={"name": "Lipiec 2024", "startDate": "2024-07-10", "endDate": "2024-07-20"},
        headers=headers,
    )
    assert created.status_code == 200, created.text
    travel_id = created.json()["id"]

    lib.add_folder(uid, str(library_root / "Fotografia"), "Fotografia")
    lib.start_scan(uid)
    _wait_for_scan(uid)

    linked, _ = lib.query_items(uid, travel_id=travel_id)
    assert {i["filename"] for i in linked} == {"DJI_0001.JPG", "DJI_0002.JPG"}
    # the May 2023 frame falls outside every travel
    unlinked, _ = lib.query_items(uid, travel_id="none")
    assert {i["filename"] for i in unlinked} == {"DSC09000.jpg"}


def test_gallery_lists_library_frames_next_to_uploads(client: TestClient, headers: dict, uid: int, library_root):
    lib.add_folder(uid, str(library_root / "Fotografia" / "DJI Air 3"), "Dron")
    lib.start_scan(uid)
    _wait_for_scan(uid)

    r = client.get("/api/photos", params={"source": "library", "per_page": 50}, headers=headers)
    assert r.status_code == 200, r.text
    items = r.json()["items"]
    assert len(items) >= 2
    assert all(i["id"].startswith("lib:") for i in items)
    assert all(i["source"] == "library" for i in items)
    # the thumbnail URL is signed, so an <img> can load it without a token
    assert "sig=" in items[0]["thumbnailPath"]


def test_signed_library_media_serves_a_thumbnail(client: TestClient, headers: dict, uid: int, library_root):
    lib.add_folder(uid, str(library_root / "Fotografia" / "Sony A7III"), "Sony")
    lib.start_scan(uid)
    _wait_for_scan(uid)

    item = client.get("/api/photos", params={"source": "library"}, headers=headers).json()["items"][0]
    r = client.get(item["thumbnailPath"])
    assert r.status_code == 200
    assert r.headers["content-type"] == "image/webp"

    unsigned = item["thumbnailPath"].split("?")[0]
    assert client.get(unsigned).status_code == 403


def test_an_emptied_folder_is_treated_as_an_unmounted_share(uid: int, library_root):
    import shutil

    camera = library_root / "Fotografia" / "Sony A7III"
    lib.add_folder(uid, str(camera), "Sony")
    lib.start_scan(uid)
    _wait_for_scan(uid)
    assert lib.query_items(uid)[1] == 1

    # an empty mount point looks exactly like this — the index must survive it
    backup = library_root / "_backup"
    shutil.move(str(camera / "2023"), str(backup))
    lib.start_scan(uid)
    state = _wait_for_scan(uid)
    assert state["removed"] == 0
    assert lib.query_items(uid)[1] == 1
    shutil.move(str(backup), str(camera / "2023"))


def test_travel_photos_include_library_frames_and_follow_date_changes(client: TestClient, headers: dict, uid: int, library_root):
    created = client.post(
        "/api/editor/travels",
        json={"name": "Maj 2023", "startDate": "2023-06-01", "endDate": "2023-06-05"},
        headers=headers,
    )
    travel_id = created.json()["id"]
    lib.add_folder(uid, str(library_root / "Fotografia" / "Sony A7III"), "Sony")
    lib.start_scan(uid)
    _wait_for_scan(uid)

    def library_ids():
        r = client.get(f"/api/travels/{travel_id}/photos", headers=headers)
        assert r.status_code == 200, r.text
        return [p["id"] for p in r.json() if p.get("source") == "library"]

    assert library_ids() == []  # the frame is from 2 May, outside the trip

    # moving the trip's dates re-attaches the frame without a rescan
    updated = client.put(
        f"/api/editor/travels/{travel_id}",
        json={"name": "Maj 2023", "startDate": "2023-05-01", "endDate": "2023-05-05"},
        headers=headers,
    )
    assert updated.status_code == 200, updated.text
    assert len(library_ids()) == 1

    # and deleting the trip releases it
    client.delete(f"/api/editor/travels/{travel_id}", headers=headers)
    assert lib.query_items(uid, travel_id="none")[1] == 1
