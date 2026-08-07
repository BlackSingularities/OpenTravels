from app.api.weather import WMO_CODES


def test_weather_icon_mapping_covers_supported_open_meteo_codes():
    assert set(WMO_CODES) == {
        0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67,
        71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99,
    }


def test_weather_icon_mapping_uses_product_weather_variants():
    variants = {weather["icon"] for weather in WMO_CODES.values()}
    assert variants == {
        "clear", "mostly-sunny", "partly-cloudy", "overcast", "fog",
        "drizzle", "heavy-drizzle", "sleet", "rain", "heavy-rain",
        "snow", "heavy-snow", "showers", "snow-showers",
        "thunderstorm", "hail",
    }
