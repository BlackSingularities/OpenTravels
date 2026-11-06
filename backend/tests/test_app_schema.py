"""The AI sees the app's real shape: generated field catalogue + canonical values on the way back."""
import hashlib
from pathlib import Path

from app.services import app_schema
from app.services.ai_editor_service import _schema_instruction

ROOT = Path(__file__).resolve().parents[2]


def test_generated_schema_is_current():
    cfg = ROOT / "frontend" / "src" / "config"
    if not (cfg / "entityFields.ts").exists():  # backend-only checkout (Docker image)
        return
    h = hashlib.sha256()
    for name in ("constants.ts", "entityFields.ts"):
        h.update((cfg / name).read_text(encoding="utf-8").replace("\r\n", "\n").encode("utf-8"))
    assert app_schema.schema()["sourceHash"] == h.hexdigest(), \
        "entityFields.ts/constants.ts changed — run: node tools/gen_entity_schema.mjs"


def test_every_ai_section_is_described():
    from app.services.ai_editor_service import AI_SECTIONS
    assert AI_SECTIONS <= set(app_schema.sections())
    text = app_schema.app_context()
    for section in AI_SECTIONS:
        assert f'section "{section}"' in text


def test_editor_prompt_carries_the_catalogue_and_real_option_lists():
    prompt = _schema_instruction("edit", "replace")
    assert "FIELD CATALOGUE" in prompt and "APPLICATION MODEL" in prompt
    for value in app_schema.enums()["activityCategories"] + app_schema.enums()["purchaseCategories"]:
        assert value in prompt
    assert "atrakcje|jedzenie" not in prompt


def test_purchase_type_becomes_category_and_is_canonical():
    data, warnings = app_schema.normalize_record("souvenir", {"name": "ESTA", "type": "esta", "currency": "usd", "pricePln": 99})
    assert data["category"] == "Wiza" and "type" not in data
    assert data["currency"] == "USD" and "pricePln" not in data


def test_activity_legacy_category_and_unknown_value():
    data, _ = app_schema.normalize_record("timeline", {"name": "Obiad", "category": "jedzenie"})
    assert data["category"] == "Restauracja"
    data, warnings = app_schema.normalize_record("timeline", {"name": "X", "category": "Kosmos"})
    assert data["category"] == "Inne" and warnings


def test_polish_transport_type_becomes_slug():
    data, _ = app_schema.normalize_record("otherTransport", {"type": "Pociąg", "from": "A", "to": "B"})
    assert data["type"] == "train"
