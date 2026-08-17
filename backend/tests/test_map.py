import math

from app.api.map import _build_photo_pins, _parse_coords


def test_parse_coords_rejects_non_finite_values():
    for coordinates in (
        "NaN,NaN",
        "Infinity,20.0",
        [math.nan, 20.0],
        [52.0, math.inf],
    ):
        assert _parse_coords(coordinates) is None


def test_photo_pins_skip_invalid_coordinates_without_breaking_valid_photos():
    photos = [
        {"id": "bad", "coordinates": "NaN,NaN"},
        {"id": "good", "coordinates": "52.2297,21.0122"},
    ]

    assert _build_photo_pins(photos) == [
        {
            "id": "good",
            "coordinates": [52.2297, 21.0122],
            "thumbnailPath": None,
            "location": None,
            "title": None,
            "date": None,
            "travelId": None,
        }
    ]
