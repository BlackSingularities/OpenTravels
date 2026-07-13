from app.services.ai_editor_service import (
    _enrich_flight_data,
    _merge_update,
    _schema_instruction,
    validate_ai_draft,
)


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


def test_enrich_flight_adds_airport_data_distance_and_timezone_aware_duration(monkeypatch):
    timezone_by_lat = {50.0777: "Europe/Warsaw", 43.6777: "America/Toronto"}
    monkeypatch.setattr(
        "app.services.ai_editor_service.get_airports",
        lambda: {
            "KRK": {"city": "Kraków", "country": "Poland", "coordinates": [50.0777, 19.7848]},
            "YYZ": {"city": "Toronto", "country": "Canada", "coordinates": [43.6777, -79.6248]},
        },
    )
    monkeypatch.setattr(
        "app.services.ai_editor_service._timezone_for_coordinates",
        lambda coordinates: timezone_by_lat[coordinates[0]],
    )

    enriched = _enrich_flight_data({
        "from": {"airport": "krk"},
        "to": {"airport": "YYZ"},
        "departureTime": "2026-07-13T12:00:00",
        "arrivalTime": "2026-07-13T15:00:00",
    })

    assert enriched["from"]["coordinates"] == [50.0777, 19.7848]
    assert enriched["from"]["timezone"] == "Europe/Warsaw"
    assert enriched["to"]["timezone"] == "America/Toronto"
    assert enriched["duration"] == 540
    assert enriched["distance"] > 6000


def test_validate_rejects_unknown_section_before_apply():
    result = validate_ai_draft(7, {
        "changes": [{
            "id": "bad",
            "section": "unknown",
            "action": "create",
            "data": {},
        }],
    })

    assert result["valid"] is False
    assert "nieobsługiwana sekcja" in result["errors"][0]


def test_validate_reports_missing_attachment_and_unassigned_file():
    result = validate_ai_draft(7, {
        "changes": [{
            "id": "travel",
            "section": "travel",
            "action": "create",
            "data": {"name": "Kanada"},
            "attachmentIds": ["missing"],
        }],
        "attachments": [{
            "id": "real",
            "filename": "bilet.pdf",
            "purpose": "transport",
        }],
    })

    assert result["valid"] is False
    assert any("brak plików missing" in error for error in result["errors"])
    assert any("bilet.pdf" in warning for warning in result["warnings"])


def test_validate_requires_target_for_update():
    result = validate_ai_draft(7, {
        "changes": [
            {"id": "travel", "section": "travel", "action": "create", "data": {"name": "Kanada"}},
            {"id": "flight", "section": "flight", "action": "update", "data": {"seatNumber": "12A"}},
        ],
    })

    assert result["valid"] is False
    assert any("wymaga targetId" in error for error in result["errors"])
