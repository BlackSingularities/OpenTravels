"""Server-side texts: the Polish sentence is the key, like in the web app."""
from contextvars import ContextVar

from . import instance
from .translations_en import EN

# Set for a request that asks for a language; background work uses the installation's.
language: ContextVar[str] = ContextVar("language", default="")


def t(text: str, **params) -> str:
    out = EN.get(text, text) if (language.get() or instance.get("language")) == "en" else text
    for name, value in params.items():
        out = out.replace("{" + name + "}", str(value))
    return out
