"""An uploaded frame from a camera without GPS: its Polish clock becomes the time at the place."""
import json

from fastapi.testclient import TestClient

from app.database import db
from app.services.library_service import camera_time_at_place


def _trip(trip_id: str = "tz-ny") -> str:
    blob = {"id": trip_id, "name": "Nowy Jork", "startDate": "2026-07-28", "endDate": "2026-08-05",
            "accommodation": [{"id": "s1", "name": "Hotel", "checkIn": "2026-07-28T15:00", "checkOut": "2026-08-05",
                               "coordinates": [40.75, -73.99], "timezone": "America/New_York"}]}
    with db() as conn:
        conn.execute("INSERT OR IGNORE INTO users (id,email,username,hashed_password,is_active,is_approved,is_admin,is_demo,data_owner_user_id) "
                     "VALUES (?,?,?,'x',1,1,0,0,NULL)", (991, "tz@example.test", "tz-user"))
        conn.execute("INSERT OR REPLACE INTO travels (id, user_id, data) VALUES (?, ?, ?)", (trip_id, 991, json.dumps(blob)))
    return trip_id


def test_polish_clock_moves_to_the_stay_zone(client: TestClient):
    trip = _trip()
    out = camera_time_at_place(991, trip, "2026-07-31", "15:59", None, "+02:00")
    assert (out["date"], out["time"], out["timezone"]) == ("2026-07-31", "09:59", "America/New_York")
    assert out["datePl"] == "2026-07-31T15:59:00"
    # hints, links and ordering read the same moment as before the move: 13:59 UTC
    from app.services.photo_location_hints import photo_moment
    moment, day_only, _ = photo_moment({"camera": "SONY ILCE-7M3", **out})
    assert not day_only and moment.strftime("%Y-%m-%dT%H:%M") == "2026-07-31T13:59"


def test_local_clocks_stay_as_they_are(client: TestClient):
    trip = _trip()
    # phone with a fix: already local
    gps = camera_time_at_place(991, trip, "2026-07-31", "09:59", "40.75,-73.99", "-04:00")
    assert (gps["date"], gps["time"]) == ("2026-07-31", "09:59") and "datePl" not in gps
    # camera set to the local zone (its offset is not the Polish one)
    local = camera_time_at_place(991, trip, "2026-07-31", "09:59", None, "-04:00")
    assert (local["date"], local["time"]) == ("2026-07-31", "09:59") and "datePl" not in local
