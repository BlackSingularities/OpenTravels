"""Server-side texts: the Polish sentence is the key, like in the web app.

Code composes Polish texts. `t()` is for texts that are stored or sent; everything
that only passes through a response (errors, labels) is translated on the way out
by `translate()` / `localize()`, which also recognise sentences with values filled in.
"""
import re
from contextvars import ContextVar
from functools import lru_cache
from typing import Any

from . import instance
from .translations_en import EN

LANGUAGES = ("pl", "en")
# Set for a request that asks for a language; background work uses the installation's.
language: ContextVar[str] = ContextVar("language", default="")


def current() -> str:
    return language.get() or instance.get("language")


def requested(accept_language: str | None) -> str:
    """The client's language from Accept-Language, or "" when it is neither."""
    first = (accept_language or "").split(",")[0].strip().lower()[:2]
    return first if first in LANGUAGES else ""


def t(text: str, **params) -> str:
    out = EN.get(text, text) if current() == "en" else text
    for name, value in params.items():
        out = out.replace("{" + name + "}", str(value))
    return out


@lru_cache
def _patterns() -> list[tuple[re.Pattern, str]]:
    found = []
    for text, english in EN.items():
        if not re.search(r"\{\w+\}", text):
            continue
        parts = re.split(r"\{(\w+)\}", text)
        regex = "".join(re.escape(p) if i % 2 == 0 else f"(?P<{p}>.+?)" for i, p in enumerate(parts))
        literal = sum(len(p) for p in parts[::2])
        found.append((literal, re.compile(regex, re.DOTALL), english))
    # The most specific sentence wins.
    return [(regex, english) for _, regex, english in sorted(found, key=lambda x: -x[0])]


def _value(text: str) -> str:
    if re.fullmatch(r"\d+,\d+", text):
        return text.replace(",", ".")
    return ", ".join(EN.get(part, part) for part in text.split(", "))


def translate(text: str) -> str:
    """Translate a finished Polish text, also one with values already in it."""
    if not text or current() != "en":
        return text
    if text in EN:
        return EN[text]
    for regex, english in _patterns():
        match = regex.fullmatch(text)
        if match:
            return re.sub(r"\{(\w+)\}", lambda m: _value(match[m[1]]), english)
    return text


def localize(value: Any) -> Any:
    """Translate every text in a response that holds only our own labels."""
    if current() != "en":
        return value
    if isinstance(value, str):
        return translate(value)
    if isinstance(value, dict):
        return {k: localize(v) for k, v in value.items()}
    if isinstance(value, list):
        return [localize(v) for v in value]
    return value
