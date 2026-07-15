import pytest

from app.services.ai_editor_service import (
    _enrich_flight_data,
    _extract_json,
    _merge_update,
    _schema_instruction,
    validate_ai_draft,
)
from app.services.editor_service import _merge_preserve


def test_schema_instruction_renders_linked_transport_contract():
    instruction = _schema_instruction("edit", "empty_only")

    assert "linkedTransports([{id, type(flight|car_trip|other), label}])" in instruction
    assert "Mode: edit" in instruction
    assert "Default edit policy: empty_only" in instruction


def test_extract_json_strips_code_fences_and_prose():
    assert _extract_json("```json\n{\"a\": 1}\n```") == {"a": 1}
    assert _extract_json("Oto:\n{\"summary\": \"ok\", \"changes\": []}\nGotowe.") == {
        "summary": "ok",
        "changes": [],
    }


def test_extract_json_tolerates_trailing_commas_in_multi_item_output():
    parsed = _extract_json('{"changes": [{"id": "c1"}, {"id": "c2"},]}')
    assert [c["id"] for c in parsed["changes"]] == ["c1", "c2"]


def test_extract_json_recovers_truncated_multi_item_output():
    # Simulates the model hitting the token limit mid-object while adding several
    # items at once — previously this raised and surfaced as a 502 crash.
    truncated = (
        '{"summary":"kilka rzeczy","changes":['
        '{"id":"c1","section":"flight","data":{"airline":"LOT"}},'
        '{"id":"c2","section":"flight","data":{"airline":"Ryan'
    )
    parsed = _extract_json(truncated)
    assert [c["id"] for c in parsed["changes"]] == ["c1", "c2"]


def test_extract_json_raises_clear_error_on_unrepairable_output():
    with pytest.raises(ValueError):
        _extract_json("to nie jest żaden JSON")


def test_merge_preserve_keeps_untouched_fields_and_clears_present_ones():
    existing = {
        "id": "f1",
        "callsign": "LOT123",
        "registration": "SP-LVA",
        "gpxUrl": "/api/gpx/x.gpx",
        "from": {"city": "Warszawa", "timezone": "Europe/Warsaw"},
        "notes": "stare",
    }
    incoming = {"notes": "", "from": {"city": "Kraków"}}

    merged = _merge_preserve(existing, incoming)

    # untouched fields survive (the data-loss bug the user reported)
    assert merged["callsign"] == "LOT123"
    assert merged["registration"] == "SP-LVA"
    assert merged["gpxUrl"] == "/api/gpx/x.gpx"
    # nested dict merges instead of being replaced wholesale
    assert merged["from"] == {"city": "Kraków", "timezone": "Europe/Warsaw"}
    # a present key (even empty) still wins so users can clear a field
    assert merged["notes"] == ""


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


def test_flight_update_preserves_untouched_fields_end_to_end(client, admin_token):
    """Regression for the reported data loss: editing a flight must not wipe
    callsign / registration / technical fields that the form didn't resend."""
    import json

    from app.database import db
    from app.services import editor_service as ed

    user_id = 1  # admin_token fixture registers the first user (id 1)
    travel_id = ed.create_travel(user_id, {"name": "Test podróż"})
    flight_id = ed.create_flight(user_id, travel_id, {
        "from": {"city": "Warszawa", "airport": "WAW", "timezone": "Europe/Warsaw"},
        "to": {"city": "Oslo", "airport": "OSL", "timezone": "Europe/Oslo"},
        "callsign": "LOT481",
        "registration": "SP-LVA",
        "duration": 110,
        "distance": 1050,
        "gpxUrl": "/api/gpx/uploads/990001/x.gpx",
    })

    # Simulate a partial edit-form save that omits callsign/registration/gpxUrl.
    assert ed.update_flight(user_id, flight_id, {
        "from": {"city": "Warszawa", "airport": "WAW"},
        "to": {"city": "Oslo", "airport": "OSL"},
        "notes": "zmieniona notatka",
    })

    with db() as conn:
        row = conn.execute(
            "SELECT data FROM flights WHERE id=? AND user_id=?", (flight_id, user_id)
        ).fetchone()
    saved = json.loads(row["data"])

    assert saved["callsign"] == "LOT481"
    assert saved["registration"] == "SP-LVA"
    assert saved["duration"] == 110
    assert saved["gpxUrl"] == "/api/gpx/uploads/990001/x.gpx"
    assert saved["from"]["timezone"] == "Europe/Warsaw"  # nested field survives
    assert saved["notes"] == "zmieniona notatka"


def test_validate_requires_target_for_update():
    result = validate_ai_draft(7, {
        "changes": [
            {"id": "travel", "section": "travel", "action": "create", "data": {"name": "Kanada"}},
            {"id": "flight", "section": "flight", "action": "update", "data": {"seatNumber": "12A"}},
        ],
    })

    assert result["valid"] is False
    assert any("wymaga targetId" in error for error in result["errors"])
