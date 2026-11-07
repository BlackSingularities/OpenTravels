"""Chronological order of photos: camera = Polish time, phone = local time."""
from app.services.photo_time import chronological, is_phone, taken_utc


def test_phone_detection():
    assert is_phone("Apple iPhone 15 Pro") and is_phone("SM-S918B") and is_phone("Pixel 8")
    assert not is_phone("Sony A7 III") and not is_phone("Canon EOS R6") and not is_phone(None)


def test_camera_in_polish_time_and_phone_in_local_time_interleave():
    # Bangkok, July: camera says 19:00 (Polish, = 17:00Z), phone says 23:30 local (= 16:30Z)
    camera = {"id": "c", "camera": "Sony A7 III", "date": "2025-07-29", "time": "19:00", "timezone": "Asia/Bangkok"}
    phone = {"id": "p", "camera": "Apple iPhone 15", "date": "2025-07-29", "time": "23:30", "timezone": "Asia/Bangkok"}
    nas = {"id": "lib:x", "source": "library", "date": "2025-07-29T18:45:00"}  # 16:45Z
    order = [p["id"] for p in chronological([camera, phone, nas])]
    assert order == ["p", "lib:x", "c"]
    assert taken_utc(camera).hour == 17


def test_undated_last_and_day_only_at_noon():
    a = {"id": "a", "date": "2025-07-29"}
    b = {"id": "b", "date": ""}
    c = {"id": "c", "camera": "Sony", "date": "2025-07-29", "time": "08:00"}
    assert [p["id"] for p in chronological([b, a, c])] == ["c", "a", "b"]
