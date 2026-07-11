from app.services.ai_editor_service import _schema_instruction


def test_schema_instruction_renders_linked_transport_contract():
    instruction = _schema_instruction("edit", "empty_only")

    assert "linkedTransports([{id, type(flight|car_trip|other), label}])" in instruction
    assert "Mode: edit" in instruction
    assert "Default edit policy: empty_only" in instruction
