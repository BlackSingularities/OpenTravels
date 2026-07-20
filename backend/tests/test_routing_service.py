import pytest

from app.services import routing_service as rs
from app.services.editor_service import parse_gpx


def test_mode_profiles_cover_requested_modes():
    for mode in ("car", "train", "metro"):
        assert mode in rs.MODE_PROFILES
    # train and metro both follow rails
    assert rs.MODE_PROFILES["train"] == "rail"
    assert rs.MODE_PROFILES["metro"] == "rail"


def test_parse_brouter_converts_lonlat_and_stats():
    data = {
        "features": [{
            "geometry": {"coordinates": [[21.0, 52.2, 100], [21.1, 52.25, 105]]},
            "properties": {"track-length": "5000", "total-time": "600"},
        }]
    }
    route = rs._parse_brouter(data)
    assert route["geometry"] == [[52.2, 21.0], [52.25, 21.1]]  # [lat, lon]
    assert route["distanceKm"] == 5.0
    assert route["durationMin"] == 10


def test_parse_brouter_rejects_empty():
    with pytest.raises(RuntimeError):
        rs._parse_brouter({"features": []})


def test_build_gpx_is_parseable_track():
    geometry = [[52.2297, 21.0122], [52.2355, 21.0090], [52.2453, 21.0053]]
    gpx = rs.build_gpx(geometry, "Trasa (metro)")
    stats = parse_gpx(gpx)
    assert stats["pointCount"] == 3
    assert stats["startCoord"] == [52.2297, 21.0122]
    assert stats["distanceKm"] > 0


def test_find_route_rejects_bad_input():
    with pytest.raises(ValueError):
        rs.find_route("car", [[52.2, 21.0]])          # too few points
    with pytest.raises(ValueError):
        rs.find_route("spaceship", [[52.2, 21.0], [52.3, 21.1]])  # bad mode


def test_friendly_error_hints():
    assert "za długa" in rs._friendly_error("operation killed by thread-priority-watchdog after 2 seconds")
    assert "danych dla tego obszaru" in rs._friendly_error("position not mapped in existing datafile")
