"""Shared AI access: OpenRouter HTTP with credit-aware retry, JSON repair and
``complete_json`` - the one-call helper every feature uses.

The provider itself is chosen per feature slot in ``ai_providers`` (OpenRouter,
OpenAI, Anthropic, Gemini, Mistral, local Ollama...); this module keeps the
OpenRouter specifics and the tolerant JSON parsing.
"""
import json
import re
from typing import Any, Optional
from urllib import error, request

from .user_service import get_ai_settings


OPENROUTER_API = "https://openrouter.ai/api/v1"
REQUEST_TIMEOUT_SECONDS = 90
MIN_USABLE_MAX_TOKENS = 2000

_AFFORDABLE_TOKENS_RE = re.compile(r"can only afford (\d+)")


def json_request(url: str, api_key: Optional[str] = None, payload: Optional[dict] = None, method: str = "GET") -> dict:
    headers = {
        "Content-Type": "application/json",
        "X-OpenRouter-Title": "Travels 2.0 AI Editor",
    }
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = request.Request(url, data=data, headers=headers, method=method)
    try:
        with request.urlopen(req, timeout=REQUEST_TIMEOUT_SECONDS) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"OpenRouter error {exc.code}: {detail}") from exc


def chat_completion(payload: dict, api_key: str, base: str = OPENROUTER_API) -> dict:
    """Call OpenRouter chat completions, auto-shrinking max_tokens once if the
    account's credit balance can't cover the requested amount — this is a
    balance issue, not a "too much data" issue, so retrying smaller usually
    still produces a usable (if shorter) draft instead of hard failing."""
    url = f"{base.rstrip('/')}/chat/completions"
    try:
        return json_request(url, api_key, payload, "POST")
    except RuntimeError as exc:
        detail = str(exc)
        if "OpenRouter error 402" not in detail:
            raise
        match = _AFFORDABLE_TOKENS_RE.search(detail)
        affordable = int(match.group(1)) if match else None
        if not affordable or affordable < MIN_USABLE_MAX_TOKENS or affordable >= payload["max_tokens"]:
            raise RuntimeError(
                "Za mało środków na koncie OpenRouter, aby wygenerować podgląd. To nie kwestia ilości "
                "danych, tylko limitu kredytów. Doładuj konto na https://openrouter.ai/settings/credits."
            ) from exc
        retry_payload = {**payload, "max_tokens": affordable - 200}
        return json_request(url, api_key, retry_payload, "POST")


def setting_float(value: Any, default: float) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def get_openrouter_config(mask_secret: bool = True) -> dict:
    """Public AI status for the frontend (name kept for API compatibility)."""
    from .ai_providers import PROVIDERS, provider_config, is_ready

    cfg = get_ai_settings(mask_secret=False)
    pid = (cfg.get("ai_main_provider") or "").strip() or "openrouter"
    p = provider_config(pid if pid in PROVIDERS else "openrouter", cfg)
    return {
        "apiKeyConfigured": is_ready(p),
        "provider": p["id"],
        "providerLabel": p["label"],
        "model": cfg.get("ai_openrouter_model") or "",
        "temperature": setting_float(cfg.get("ai_openrouter_temperature"), 0.2),
    }


def list_openrouter_models() -> list[dict]:
    cfg = get_ai_settings(mask_secret=False)
    data = json_request(f"{OPENROUTER_API}/models", cfg.get("ai_openrouter_api_key") or None)
    models = []
    for item in data.get("data", []):
        model_id = item.get("id")
        if not model_id:
            continue
        models.append({
            "id": model_id,
            "name": item.get("name") or model_id,
            "contextLength": item.get("context_length"),
            "inputModalities": item.get("architecture", {}).get("input_modalities", []),
            "outputModalities": item.get("architecture", {}).get("output_modalities", []),
        })
    models.sort(key=lambda m: m["id"])
    return models


def require_credentials(feature: Optional[str] = None) -> dict:
    """Resolved provider config for a feature slot (see ai_providers.resolve)."""
    from .ai_providers import resolve
    return resolve(feature or "main")


# ── JSON repair ─────────────────────────────────────────────────────────────

def strip_code_fences(raw: str) -> str:
    raw = (raw or "").strip()
    if raw.startswith("```"):
        raw = re.sub(r"^```[a-zA-Z0-9_-]*\s*", "", raw)
        if raw.endswith("```"):
            raw = raw[:-3]
    return raw.strip()


def outermost_json_object(raw: str) -> Optional[str]:
    """Span from the first '{' to its matching '}', honouring string literals.

    When the object is truncated (model hit the token limit) no matching brace is
    found, so we return everything from the first '{' onward for repair."""
    start = raw.find("{")
    if start < 0:
        return None
    depth = 0
    in_str = False
    escape = False
    for i in range(start, len(raw)):
        ch = raw[i]
        if in_str:
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == '"':
                in_str = False
            continue
        if ch == '"':
            in_str = True
        elif ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return raw[start:i + 1]
    return raw[start:]


def remove_trailing_commas(raw: str) -> str:
    return re.sub(r",(\s*[}\]])", r"\1", raw)


def repair_truncated_json(raw: str) -> str:
    """Best-effort close of a JSON object cut off mid-output: close a dangling
    string, drop a trailing partial token, then close every open bracket/brace."""
    in_str = False
    escape = False
    stack: list[str] = []
    for ch in raw:
        if in_str:
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == '"':
                in_str = False
            continue
        if ch == '"':
            in_str = True
        elif ch in "{[":
            stack.append(ch)
        elif ch in "}]" and stack:
            stack.pop()
    result = raw
    if in_str:
        result += '"'
    # Drop a trailing dangling key/comma such as  ... , "callsign":  or  ... ,
    result = re.sub(r",\s*\"[^\"]*\"\s*:?\s*$", "", result)
    result = re.sub(r",\s*$", "", result)
    for opener in reversed(stack):
        result += "}" if opener == "{" else "]"
    return result


def extract_json(text: str) -> dict:
    """Parse the model's JSON output, tolerating code fences, prose wrappers,
    trailing commas and truncation. A refusal to hard-crash on messy multi-change
    output is the whole point — the previous version raised on the first hiccup."""
    raw = strip_code_fences(text)
    candidate = outermost_json_object(raw) or raw
    attempts = (
        candidate,
        remove_trailing_commas(candidate),
        remove_trailing_commas(repair_truncated_json(candidate)),
    )
    last_error: Optional[Exception] = None
    for attempt in attempts:
        try:
            parsed = json.loads(attempt)
            if isinstance(parsed, dict):
                from .text_style import plain_dashes
                return plain_dashes(parsed)
        except json.JSONDecodeError as exc:
            last_error = exc
    raise ValueError(
        "Model AI zwrócił niepoprawny JSON, którego nie udało się naprawić. "
        "Spróbuj ponownie lub podziel polecenie na mniejsze części."
    ) from last_error


def complete_json(
    system_prompt: str,
    user_prompt: str,
    *,
    max_tokens: int = 32000,
    temperature: Optional[float] = None,
    usage_user_id: Optional[int] = None,
    usage_operation: str = "ai",
    feature: Optional[str] = None,
) -> tuple[dict, str]:
    """Ask the configured model for one JSON object. Returns (parsed, model_id).

    ``feature`` selects a per-feature slot (provider + model) from ai_providers."""
    from .ai_providers import chat
    from .text_style import NO_DASH_RULE

    provider = require_credentials(feature)
    model = provider["model"]
    payload = {
        "model": model,
        "temperature": provider["temperature"] if temperature is None else temperature,
        "max_tokens": max_tokens,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": f"{system_prompt}\n\n{NO_DASH_RULE}"},
            {"role": "user", "content": user_prompt},
        ],
    }
    response = chat(provider, payload)
    if usage_user_id is not None:
        from .ai_usage_service import record_usage, response_cost
        record_usage(usage_user_id, response_cost(response), usage_operation, {"model": model, "provider": provider["id"]})
    content = (response.get("choices") or [{}])[0].get("message", {}).get("content") or ""
    return extract_json(content), model
