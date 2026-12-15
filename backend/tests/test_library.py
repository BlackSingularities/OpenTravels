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

def test_date_comes_from_the_folder_layout():
    assert lib.date_from_path(["DJI Air 3", "2024", "07 - Lipiec", "02"], "DJI_0001.JPG") == ("2024-07-02", "folder")


def test_day_folders_without_zero_or_with_a_description():
    assert lib.date_from_path(["2015", "01 - Styczeń", "1"], "DSC0001.JPG") == ("2015-01-01", "folder")
    assert lib.date_from_path(["2015", "01 - Styczeń", "31 Studniówka"], "DSC0002.JPG") == ("2015-01-31", "folder")


def test_subfolders_below_the_day_keep_its_date():
    parts = ["Sony SLT a77II", "2019", "05 - Maj", "12", "[Developed]"]
    assert lib.date_from_path(parts, "DSC0003.jpg") == ("2019-05-12", "folder")


def test_the_folder_wins_over_a_date_in_the_filename():
    # a DJI file renamed or copied into another day's folder belongs to that day
    assert lib.date_from_path(["2024", "07 - Lipiec", "14"], "DJI_20240702172329_0022_D.jpg") == ("2024-07-14", "folder")


def test_filename_fills_in_only_where_the_folders_say_nothing():
    assert lib.date_from_path(["Ryju"], "DJI_20240702172329_0022_D.jpg") == ("2024-07-02", "filename")
    assert lib.date_from_path(["2024", "07 - Lipiec"], "DJI_20240702172329.jpg") == ("2024-07-02", "filename")
    # disagreeing with the month folder, the filename is ignored
    assert lib.date_from_path(["2024", "07 - Lipiec"], "scan_20190101.jpg") == ("2024-07-01", "month")


def test_an_undated_folder_yields_no_date():
    assert lib.date_from_path(["podróż kanada-usa"], "DSC01234.jpg") == (None, None)


def test_camera_is_the_pointed_folder_or_the_one_above_a_year():
    assert lib.camera_for(["2025", "02 - Luty", "03"], "Sony A7III") == "Sony A7III"
    assert lib.camera_for(["Ryju2"], "Sony A7III") == "Sony A7III"
    assert lib.camera_for(["Sony A7III", "2025", "02 - Luty"], "Fotografia") == "Sony A7III"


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


def _indexed(uid: int):
    """Every indexed frame: those of trips and those the app leaves out."""
    shown, n = lib.query_items(uid)
    left_out, k = lib.query_items(uid, travel_id="none")
    return shown + left_out, n + k


@pytest.fixture
def may_trip(client: TestClient, headers: dict):
    """A trip around the Sony frame of 2 May 2023."""
    body = {"name": "Majówka 2023", "startDate": "2023-05-01", "endDate": "2023-05-03"}
    tid = client.post("/api/editor/travels", json=body, headers=headers).json()["id"]
    yield tid
    client.delete(f"/api/editor/travels/{tid}", headers=headers)


# ── scanning ──────────────────────────────────────────────────────────────────

def test_scan_indexes_media_and_skips_raw(uid: int, library_root):
    lib.add_folder(uid, str(library_root / "Fotografia"), "Fotografia")
    lib.start_scan(uid)
    state = _wait_for_scan(uid)

    assert state.get("error") is None
    assert state["added"] == 3
    assert state["skippedRaw"] == 1

    items, total = _indexed(uid)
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

    items, _ = _indexed(uid)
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
    assert _indexed(uid)[1] == 1

    lib.remove_folder(uid, folder["id"])
    assert _indexed(uid)[1] == 0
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


def test_frames_outside_every_trip_are_left_out_everywhere(client: TestClient, headers: dict, uid: int, library_root):
    lib.add_folder(uid, str(library_root / "Fotografia" / "Sony A7III"), "Sony")
    lib.start_scan(uid)
    _wait_for_scan(uid)
    frame = lib.query_items(uid, travel_id="none")[0][0]
    lib.update_item(uid, frame["id"], {"coordinates": [52.2297, 21.0122]})

    def shown():
        ids = set()
        for url, params in (("/api/photos", {"per_page": 200}), ("/api/photos", {"travel_id": "none"}),
                            ("/api/library", {}), ("/api/library", {"travel_id": "none"})):
            ids |= {i["id"] for i in client.get(url, params=params, headers=headers).json()["items"]}
        return ids | {p["id"] for p in lib.map_pins(uid)}

    assert frame["id"] not in shown()
    meta = lib.meta(uid)
    assert (meta["total"], meta["indexed"], meta["unlinked"], meta["withGps"]) == (0, 1, 1, 0)

    # a trip added later picks the frame up, deleting it lets the frame go again
    body = {"name": "Majówka", "startDate": "2023-05-01", "endDate": "2023-05-03"}
    tid = client.post("/api/editor/travels", json=body, headers=headers).json()["id"]
    assert frame["id"] in shown() and lib.meta(uid)["total"] == 1
    client.delete(f"/api/editor/travels/{tid}", headers=headers)
    assert frame["id"] not in shown()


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


def test_signed_library_media_serves_a_thumbnail(client: TestClient, headers: dict, uid: int, library_root, may_trip):
    lib.add_folder(uid, str(library_root / "Fotografia" / "Sony A7III"), "Sony")
    lib.start_scan(uid)
    _wait_for_scan(uid)

    item = client.get("/api/photos", params={"source": "library"}, headers=headers).json()["items"][0]
    r = client.get(item["thumbnailPath"])
    assert r.status_code == 200
    assert r.headers["content-type"] == "image/webp"
    # the browser revalidates instead of downloading again
    again = client.get(item["thumbnailPath"], headers={"If-None-Match": r.headers["etag"]})
    assert again.status_code == 304

    unsigned = item["thumbnailPath"].split("?")[0]
    assert client.get(unsigned).status_code == 403


def test_an_emptied_folder_is_treated_as_an_unmounted_share(uid: int, library_root):
    import shutil

    camera = library_root / "Fotografia" / "Sony A7III"
    lib.add_folder(uid, str(camera), "Sony")
    lib.start_scan(uid)
    _wait_for_scan(uid)
    assert _indexed(uid)[1] == 1

    # an empty mount point looks exactly like this — the index must survive it
    backup = library_root / "_backup"
    shutil.move(str(camera / "2023"), str(backup))
    lib.start_scan(uid)
    state = _wait_for_scan(uid)
    assert state["removed"] == 0
    assert _indexed(uid)[1] == 1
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


def test_thumbnails_are_kept_on_disk_and_served_without_the_nas(
    client: TestClient, headers: dict, uid: int, library_root, tmp_path, monkeypatch
):
    monkeypatch.setattr(lib, "_disk_root", lambda: tmp_path / "cache" / "nas-thumbs")
    lib.add_folder(uid, str(library_root / "Fotografia" / "DJI Air 3"), "Dron")
    lib.start_scan(uid)
    _wait_for_scan(uid)
    item = client.get("/api/photos", params={"source": "library"}, headers=headers).json()["items"][0]
    first = client.get(item["thumbnailPath"])
    assert first.status_code == 200
    kept = list((tmp_path / "cache" / "nas-thumbs").rglob("*.webp"))
    assert len(kept) == 1 and lib.storage_usage()["thumbnails"] == 1
    # originals are never copied
    assert not (settings.data_path / "assets" / "library_thumbs").exists()

    # a server restart empties RAM, the NAS goes away: the tile still comes back
    lib._caches["thumb"].clear(); lib._cache_bytes["thumb"] = 0
    for f in library_root.rglob("*.JPG"):
        f.rename(f.with_suffix(".gone"))
    try:
        again = client.get(item["thumbnailPath"])
        assert again.status_code == 200 and again.content == first.content
        assert client.get(item["thumbnailPath"], headers={"If-None-Match": first.headers["etag"]}).status_code == 304
    finally:
        for f in library_root.rglob("*.gone"):
            f.rename(f.with_suffix(".JPG"))

    # forgetting the folder removes its thumbnails too
    for folder in lib.list_folders(uid):
        lib.remove_folder(uid, folder["id"])
    assert not list((tmp_path / "cache" / "nas-thumbs").rglob("*.webp"))


def test_the_thumbnail_budget_drops_the_least_recently_served(tmp_path, monkeypatch):
    import os
    monkeypatch.setattr(lib, "_disk_root", lambda: tmp_path / "cache" / "nas-thumbs")
    monkeypatch.setattr(settings, "library_thumb_cache_mb", 1)
    monkeypatch.setattr(lib, "_disk_bytes", None)
    blob = b"x" * 300_000
    for n in range(3):
        path = lib._disk_file(1, f"item{n}", 100)
        lib._disk_put(path, blob)
        os.utime(path, (1000 + n, 1000 + n))
    lib._disk_put(lib._disk_file(1, "item3", 100), blob)  # 4 × 300 kB > 1 MB
    left = sorted(p.name for p in (tmp_path / "cache" / "nas-thumbs").rglob("*.webp"))
    assert "item0-100.webp" not in left and "item3-100.webp" in left
    assert sum(p.stat().st_size for p in (tmp_path / "cache" / "nas-thumbs").rglob("*.webp")) <= 1024 * 1024


def test_a_scan_can_be_cancelled_without_losing_the_index(uid: int, library_root, monkeypatch):
    lib.add_folder(uid, str(library_root / "Fotografia" / "Sony A7III"), "Sony")
    lib.start_scan(uid)
    _wait_for_scan(uid)
    assert _indexed(uid)[1] == 1

    # cancel as soon as the next pass starts reading
    original = lib._walk_media

    def walk_then_cancel(root):
        lib.cancel_scan(uid)
        yield from original(root)

    monkeypatch.setattr(lib, "_walk_media", walk_then_cancel)
    lib.start_scan(uid, full=True)
    state = _wait_for_scan(uid)
    assert state["cancelled"] is True
    assert state["removed"] == 0
    assert _indexed(uid)[1] == 1


def test_cancel_endpoint_without_a_running_scan(client: TestClient, headers: dict):
    r = client.post("/api/library/scan/cancel", headers=headers)
    assert r.status_code == 200
    assert r.json()["running"] is False


def test_rows_of_a_removed_folder_never_come_back(uid: int, library_root):
    folder = lib.add_folder(uid, str(library_root / "Fotografia" / "DJI Air 3"), "Dron")
    # a row written by a scan that outlived its folder
    lib._flush([(
        "orphan1", uid, "gone-folder", "/x.jpg", "x.jpg", "x.jpg", "photo", "Dron",
        "2024-07-02T12:00:00", "folder", None, None, None, None, None, 1, 1.0, lib.INDEX_REV, None,
    )])
    assert lib.purge_orphans(uid) == 1
    lib.remove_folder(uid, folder["id"])
    assert _indexed(uid)[1] == 0


def test_portrait_frames_report_their_displayed_size(tmp_path):
    from PIL import Image

    path = tmp_path / "portrait.jpg"
    img = Image.new("RGB", (40, 30))
    exif = img.getexif()
    exif[274] = 6  # rotate 90° CW on display
    img.save(path, "JPEG", exif=exif)
    meta = lib.read_photo_meta(path)
    assert (meta["width"], meta["height"]) == (30, 40)


def test_viewer_gets_a_screen_rendition_and_file_metadata(client: TestClient, headers: dict, uid: int, library_root, may_trip):
    lib.add_folder(uid, str(library_root / "Fotografia" / "Sony A7III"), "Sony")
    lib.start_scan(uid)
    _wait_for_scan(uid)

    item = client.get("/api/photos", params={"source": "library"}, headers=headers).json()["items"][0]
    # the viewer shows a screen-sized rendition first, the original only on demand
    view = client.get(item["previewPath"])
    assert view.status_code == 200
    assert view.headers["content-type"] == "image/webp"
    assert view.headers["etag"] != client.get(item["thumbnailPath"]).headers["etag"]

    meta = client.get(f"/api/photos/{item['id']}/exif", headers=headers).json()
    assert meta["available"] is True and meta["source"] == "library"
    assert meta["file"]["width"] == 12 and meta["file"]["height"] == 8
    assert meta["file"]["format"] == "JPEG"


def test_nas_preview_reads_the_embedded_mpf_preview(tmp_path):
    """Camera JPEGs carry a ~1600 px preview; a tile must come from it, not
    from decoding the whole original pulled over SMB."""
    from PIL import Image
    import io

    path = tmp_path / "DSC0001.JPG"
    Image.new("RGB", (3000, 2000), (0, 200, 0)).save(
        path, "MPO", save_all=True, append_images=[Image.new("RGB", (1200, 800), (0, 0, 255))], quality=90,
    )
    item = {"mediaType": "photo", "path": str(path), "libraryId": "mpf-test"}
    _, data = lib.render_preview(1, item, "thumb")
    tile = Image.open(io.BytesIO(data))
    assert max(tile.size) == 480
    r, g, b = tile.getpixel((10, 10))
    assert b > 200 and g < 50  # the blue preview frame, not the green original


def test_upload_exif_endpoint_reads_the_stored_file(client: TestClient, headers: dict):
    from app.services import photo_exif_service as exif_service

    assert exif_service.upload_file_path("/api/images/../../etc/passwd") is None
    r = client.get("/api/photos/does-not-exist/exif", headers=headers)
    assert r.status_code == 404


def test_bulk_patch_assigns_hides_and_unhides_frames(client: TestClient, headers: dict, uid: int, library_root):
    tid = client.post("/api/editor/travels", json={"name": "Maj 2023", "startDate": "2023-04-01", "endDate": "2023-04-03"}, headers=headers).json()["id"]
    lib.add_folder(uid, str(library_root / "Fotografia"), "Fotografia")
    lib.start_scan(uid)
    _wait_for_scan(uid)
    unlinked, _ = lib.query_items(uid, travel_id="none")
    ids = [i["id"] for i in unlinked]
    assert ids

    r = client.patch("/api/library/items", json={"ids": ids, "patch": {"travelId": tid, "favorite": True}}, headers=headers)
    assert r.status_code == 200 and r.json()["updated"] == len(ids)
    linked, _ = lib.query_items(uid, travel_id=tid)
    assert {i["id"] for i in linked} == set(ids) and all(i["favorite"] for i in linked)
    lib.match_travels(uid)  # a manual link survives the date rule
    assert {i["id"] for i in lib.query_items(uid, travel_id=tid)[0]} == set(ids)

    assert client.patch("/api/library/items", json={"ids": ids, "patch": {"travelId": "nope"}}, headers=headers).status_code == 400

    assert client.patch("/api/library/items", json={"ids": ids, "patch": {"hidden": True}}, headers=headers).json()["updated"] == len(ids)
    hidden = client.get("/api/library", params={"hidden": "only"}, headers=headers).json()["items"]
    assert {i["id"] for i in hidden} == set(ids)
    assert not any(i["id"] in ids for i in client.get("/api/photos", params={"per_page": 200}, headers=headers).json()["items"])
    client.patch("/api/library/items", json={"ids": ids, "patch": {"hidden": False, "travelId": None}}, headers=headers)
    assert {i["id"] for i in lib.query_items(uid, travel_id="none")[0]} == set(ids)


# ── capture time and the day at the place ─────────────────────────────────────

def _jpeg_with_times(path: Path, original: str, written: str) -> None:
    """A Camera Raw export: DateTimeOriginal in the Exif sub-IFD, DateTime = export time."""
    from PIL import Image

    path.parent.mkdir(parents=True, exist_ok=True)
    exif = Image.Exif()
    exif[306] = written
    exif.get_ifd(0x8769)[36867] = original
    Image.new("RGB", (12, 8), (40, 90, 160)).save(path, "JPEG", exif=exif.tobytes())


def test_capture_time_is_date_time_original_not_the_export_time(tmp_path):
    f = tmp_path / "DSC02138.jpg"
    _jpeg_with_times(f, "2026:07:23 00:07:22", "2026:08:23 04:15:58")
    meta = lib.read_photo_meta(f)
    assert meta["taken_at"] == "2026-07-23T00:07:22"
    assert meta["modified_at"] == "2026-08-23T04:15:58"


def test_frames_land_on_the_local_day_of_the_trip(client: TestClient, headers: dict, uid: int, tmp_path_factory, monkeypatch):
    """Camera clock = Polish time. 00:07 on the 23rd in Warsaw is 18:07 on the 22nd
    in Toronto, so the frame belongs to the 22nd and to a trip that ends that day."""
    import json
    from app.database import db

    root = tmp_path_factory.mktemp("nas-tz")
    day = root / "Sony A7III" / "2026" / "07 - Lipiec" / "23"
    _jpeg_with_times(day / "DSC02138.jpg", "2026:07:23 00:07:22", "2026:08:23 04:15:58")
    _jpeg_with_times(day / "DSC02200.jpg", "2026:07:23 10:00:00", "2026:08:23 04:16:00")  # 04:00 in Toronto
    monkeypatch.setattr(settings, "library_roots", [root], raising=False)

    created = client.post(
        "/api/editor/travels",
        json={"name": "Kanada", "startDate": "2026-07-13", "endDate": "2026-07-22"},
        headers=headers,
    )
    travel_id = created.json()["id"]
    with db() as conn:
        blob = json.loads(conn.execute("SELECT data FROM travels WHERE id=?", (travel_id,)).fetchone()["data"])
        blob["accommodation"] = [{"name": "Toronto", "city": "Toronto", "timezone": "America/Toronto",
                                  "checkIn": "2026-07-14T15:00:00", "checkOut": "2026-07-22T11:00:00"}]
        conn.execute("UPDATE travels SET data=? WHERE id=?", (json.dumps(blob), travel_id))

    lib.add_folder(uid, str(root / "Sony A7III"), "Sony")
    lib.start_scan(uid)
    _wait_for_scan(uid)

    items = {i["filename"]: i for i in _indexed(uid)[0]}
    late = items["DSC02138.jpg"]
    assert late["dateSource"] == "exif"
    assert late["datePl"] == "2026-07-23T00:07:22"
    assert late["date"] == "2026-07-22T18:07:22"
    assert late["timezone"] == "America/Toronto"
    assert late["travelId"] == travel_id
    # 10:00 Polish = 04:00 on the 23rd in Toronto → after the trip, back on Polish time
    assert items["DSC02200.jpg"]["travelId"] is None

    r = client.get(f"/api/travels/{travel_id}/photos", headers=headers)
    lib_photos = [p for p in r.json() if p.get("source") == "library"]
    assert [p["date"][:10] for p in lib_photos] == ["2026-07-22"]
    assert lib_photos[0]["takenUtc"] == "2026-07-22T22:07:22Z"


def test_gps_zone_wins_over_the_stay(uid: int, tmp_path_factory, monkeypatch):
    root = tmp_path_factory.mktemp("nas-gps")
    _jpeg_with_times(root / "Cam" / "2025" / "07 - Lipiec" / "29" / "A.jpg", "2025:07:29 19:04:00", "2025:09:01 10:00:00")
    monkeypatch.setattr(settings, "library_roots", [root], raising=False)
    lib.add_folder(uid, str(root / "Cam"), "Cam")
    lib.start_scan(uid)
    _wait_for_scan(uid)
    item = _indexed(uid)[0][0]
    lib.update_item(uid, item["id"], {"coordinates": [13.75, 100.5]})  # Bangkok
    item = lib.get_item(uid, item["id"])
    if item["timezone"] is None or item["timezone"] == "Europe/Warsaw":
        pytest.skip("timezonefinder not installed")
    assert item["timezone"] == "Asia/Bangkok"
    assert item["date"] == "2025-07-30T00:04:00"


def test_gps_frame_time_is_local_at_the_fix():
    """A phone/drone frame keeps the local clock: Toronto 15:25 is 21:25 in Poland (summer)."""
    from app.services.library_service import local_to_polish
    from app.services.derived_fields import _tz_for
    if not _tz_for([43.65, -79.38]):
        pytest.skip("timezonefinder not installed")
    assert local_to_polish("2026-07-16T15:25:00", 43.65, -79.38) == "2026-07-16T21:25:00"
    # bad input stays as it was
    assert local_to_polish("garbage", 43.65, -79.38) == "garbage"
