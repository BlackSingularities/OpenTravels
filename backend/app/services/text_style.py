"""House style for text written by the AI models.

The user does not want dashes used as punctuation (— or a spaced –) anywhere in generated text: they read as
machine prose. Every model answer goes through ``plain_dashes`` (see
``openrouter_client.extract_json``) and the plan document applies it again on
save, so older stored text loses them the next time it is written.
"""
from __future__ import annotations

import re
from typing import Any

_RANGE = re.compile(r"(\d)[ \t]*[—–][ \t]*(\d)")          # 17—23 → 17–23
_LINE_START = re.compile(r"(^|\n)([ \t]*)[—–][ \t]+")   # "— item" → "- item"
_SPACED = re.compile(r"[ \t]*—[ \t]*|[ \t]+–[ \t]+")  # "Monreale — katedra" / "Monreale – katedra" → "Monreale, katedra"


def plain_dashes(value: Any) -> Any:
    """Replace em-dashes in a string, or in every string of a JSON-like value."""
    if isinstance(value, str):
        if "—" not in value and " – " not in value and "\n– " not in value and not value.startswith("– "):
            return value
        text = _RANGE.sub(r"\1–\2", value)
        text = _LINE_START.sub(r"\1\2- ", text)
        text = _SPACED.sub(", ", text)
        text = re.sub(r",\s*([,.:;!?)])", r"\1", text)   # "X — ." / "— ," leftovers
        text = re.sub(r"\(\s*,\s*", "(", text)
        return text
    if isinstance(value, dict):
        return {k: plain_dashes(v) for k, v in value.items()}
    if isinstance(value, list):
        return [plain_dashes(v) for v in value]
    return value


NO_DASH_RULE = "Nie używaj pauzy (—) w żadnym tekście: zamiast niej przecinek, dwukropek albo nowe zdanie."
