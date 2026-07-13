from app.services.ai_editor_service import _merge_update, _schema_instruction


def test_schema_instruction_renders_linked_transport_contract():
    instruction = _schema_instruction("edit", "empty_only")

    assert "linkedTransports([{id, type(flight|car_trip|other), label}])" in instruction
    assert "Mode: edit" in instruction
    assert "Default edit policy: empty_only" in instruction


def test_replace_update_preserves_omitted_nested_flight_fields():
    existing = {
        "from": {"city": "Warszawa", "airport": "WAW", "coordinates": [52.16, 20.96]},
        "duration": 120,
    }
    incoming = {"from": {"city": "Kraków", "airport": "KRK"}}

    merged = _merge_update(existing, incoming, "replace")

    assert merged["from"] == {
        "city": "Kraków",
        "airport": "KRK",
        "coordinates": [52.16, 20.96],
    }
    assert merged["duration"] == 120
