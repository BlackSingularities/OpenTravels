"""AI providers — one call shape for every model the admin can configure.

Every caller builds an OpenAI-style chat payload (``messages`` with text /
``image_url`` / ``file`` parts, ``max_tokens``, ``response_format``) and gets an
OpenAI-style response back (``choices[0].message.content``, ``finish_reason``,
``usage``). Adapters translate for providers with their own API (Anthropic).

Settings (``app_settings``, ``ai_*`` keys, API keys encrypted at rest):
* ``ai_<provider>_api_key`` / ``ai_<provider>_base_url`` per provider
  (OpenRouter keeps its historical ``ai_openrouter_api_key``).
* Feature slots: the main slot (``ai_main_provider`` + ``ai_openrouter_model`` +
  ``ai_openrouter_temperature`` — legacy names kept so existing installs keep
  working) and the recorder slot (``ai_recorder_provider`` / ``_model`` /
  ``_temperature``; an empty model falls back to the main slot).
* ``ai_web_search`` / ``ai_web_search_max``: whether the model may search the web
  and how many times per call (see ``web_search``).
"""
from __future__ import annotations

import json
import re
from typing import Any, Optional
from urllib import error, request

from . import web_search
from .user_service import get_ai_settings

REQUEST_TIMEOUT_SECONDS = 120

# kind: "openai" = OpenAI-compatible /chat/completions; "anthropic" = Messages API.
PROVIDERS: dict[str, dict[str, Any]] = {
    "openrouter": {"label": "OpenRouter", "kind": "openai", "base": "https://openrouter.ai/api/v1",
                   "docs": "https://openrouter.ai/keys", "files": True, "web": True},
    "openai": {"label": "OpenAI", "kind": "openai", "base": "https://api.openai.com/v1",
               "docs": "https://platform.openai.com/api-keys"},
    "anthropic": {"label": "Anthropic (Claude)", "kind": "anthropic", "base": "https://api.anthropic.com/v1",
                  "docs": "https://console.anthropic.com/settings/keys", "files": True, "web": True},
    "google": {"label": "Google Gemini", "kind": "openai", "base": "https://generativelanguage.googleapis.com/v1beta/openai",
               "docs": "https://aistudio.google.com/apikey"},
    "mistral": {"label": "Mistral", "kind": "openai", "base": "https://api.mistral.ai/v1",
                "docs": "https://console.mistral.ai/api-keys"},
    "groq": {"label": "Groq", "kind": "openai", "base": "https://api.groq.com/openai/v1",
             "docs": "https://console.groq.com/keys"},
    "deepseek": {"label": "DeepSeek", "kind": "openai", "base": "https://api.deepseek.com/v1",
                 "docs": "https://platform.deepseek.com/api_keys"},
    "xai": {"label": "xAI (Grok)", "kind": "openai", "base": "https://api.x.ai/v1",
            "docs": "https://console.x.ai"},
    "together": {"label": "Together AI", "kind": "openai", "base": "https://api.together.xyz/v1",
                 "docs": "https://api.together.ai/settings/api-keys"},
    "fireworks": {"label": "Fireworks AI", "kind": "openai", "base": "https://api.fireworks.ai/inference/v1",
                  "docs": "https://fireworks.ai/account/api-keys"},
    "cerebras": {"label": "Cerebras", "kind": "openai", "base": "https://api.cerebras.ai/v1",
                 "docs": "https://cloud.cerebras.ai"},
    "perplexity": {"label": "Perplexity", "kind": "openai", "base": "https://api.perplexity.ai",
                   "docs": "https://www.perplexity.ai/settings/api", "noModelList": True},
    "azure": {"label": "Azure OpenAI", "kind": "openai", "base": "", "customBase": True,
              "docs": "https://portal.azure.com", "azure": True,
              "hint": "Adres wdrożenia, np. https://<zasób>.openai.azure.com/openai/v1"},
    "ollama": {"label": "Ollama (lokalnie)", "kind": "openai", "base": "http://localhost:11434/v1",
               "customBase": True, "keyOptional": True, "docs": "https://ollama.com/library"},
    "lmstudio": {"label": "LM Studio (lokalnie)", "kind": "openai", "base": "http://localhost:1234/v1",
                 "customBase": True, "keyOptional": True, "docs": "https://lmstudio.ai"},
    "custom": {"label": "Własny endpoint (zgodny z OpenAI)", "kind": "openai", "base": "",
               "customBase": True, "keyOptional": True, "docs": None,
               "hint": "Np. vLLM, LiteLLM, LocalAI — adres kończący się na /v1"},
}

SLOTS = {
    "main": {"provider": "ai_main_provider", "model": "ai_openrouter_model", "temperature": "ai_openrouter_temperature"},
    "recorder": {"provider": "ai_recorder_provider", "model": "ai_recorder_model", "temperature": "ai_recorder_temperature"},
}


def key_setting(pid: str) -> str:
    return "ai_openrouter_api_key" if pid == "openrouter" else f"ai_{pid}_api_key"


def base_setting(pid: str) -> str:
    return f"ai_{pid}_base_url"


def _float(v: Any, default: float) -> float:
    try:
        return float(v)
    except (TypeError, ValueError):
        return default


def provider_config(pid: str, cfg: Optional[dict] = None) -> dict:
    if pid not in PROVIDERS:
        raise ValueError(f"Nieznany dostawca AI: {pid}")
    cfg = cfg if cfg is not None else get_ai_settings(mask_secret=False)
    meta = PROVIDERS[pid]
    custom = (cfg.get(base_setting(pid)) or "").strip().rstrip("/")
    return {"id": pid, **meta, "base": custom or meta["base"], "baseSet": bool(custom),
            "apiKey": (cfg.get(key_setting(pid)) or "").strip()}


def is_ready(p: dict) -> bool:
    # Self-hosted endpoints count only once the admin confirmed an address —
    # the localhost default would never answer from inside the Docker container.
    if p.get("customBase") and not p.get("baseSet"):
        return False
    return bool(p.get("base")) and (bool(p.get("apiKey")) or bool(p.get("keyOptional")))


def resolve(feature: str = "main") -> dict:
    """Provider + model + temperature for a feature slot, or ValueError (→ HTTP 400)."""
    cfg = get_ai_settings(mask_secret=False)
    main = SLOTS["main"]
    slot = SLOTS.get(feature, main)
    model = (cfg.get(slot["model"]) or "").strip()
    if feature != "main" and not model:
        slot, model = main, (cfg.get(main["model"]) or "").strip()
    pid = (cfg.get(slot["provider"]) or "").strip() or (cfg.get(main["provider"]) or "").strip() or "openrouter"
    temperature = _float(cfg.get(slot["temperature"]), _float(cfg.get(main["temperature"]), 0.2))
    p = provider_config(pid, cfg)
    if not model or not is_ready(p):
        raise ValueError("AI settings are not configured")
    return {**p, "model": model, "temperature": temperature, "webSearch": web_search.settings(cfg)}


# ── HTTP ────────────────────────────────────────────────────────────────────

def _http(url: str, headers: dict, payload: Optional[dict] = None, method: str = "GET", label: str = "AI",
          timeout: int = REQUEST_TIMEOUT_SECONDS) -> dict:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = request.Request(url, data=data, headers={"Content-Type": "application/json", **headers}, method=method)
    try:
        with request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"{label} error {exc.code}: {detail[:800]}") from exc
    except error.URLError as exc:
        raise RuntimeError(f"{label}: brak połączenia z {url} ({exc.reason})") from exc


def _openai_headers(p: dict) -> dict:
    headers: dict = {}
    if p.get("apiKey"):
        if p.get("azure"):
            headers["api-key"] = p["apiKey"]
        else:
            headers["Authorization"] = f"Bearer {p['apiKey']}"
    if p["id"] == "openrouter":
        headers["X-OpenRouter-Title"] = "Travels 2.0"
    return headers


def _anthropic_headers(p: dict) -> dict:
    return {"x-api-key": p.get("apiKey") or "", "anthropic-version": "2023-06-01"}


# ── chat ────────────────────────────────────────────────────────────────────

ENGLISH_OUTPUT = (
    "Language: write every text meant for the reader (titles, descriptions, notes, summaries, tips, warnings) "
    "in English, even where the instructions above say Polish. Keep JSON keys, ids, dates and the listed "
    "enum values exactly as specified."
)


def _with_language(payload: dict) -> dict:
    """Prompts are written in Polish; an English installation or request gets English text back."""
    from ..i18n import current
    if current() != "en":
        return payload
    messages = list(payload.get("messages") or [])
    first = next((i for i, m in enumerate(messages) if m.get("role") == "system" and isinstance(m.get("content"), str)), None)
    if first is None:
        messages.insert(0, {"role": "system", "content": ENGLISH_OUTPUT})
    else:
        messages[first] = {**messages[first], "content": messages[first]["content"] + "\n\n" + ENGLISH_OUTPUT}
    return {**payload, "messages": messages}


def chat(p: dict, payload: dict) -> dict:
    """Send an OpenAI-style payload to provider ``p`` (from ``resolve``)."""
    payload = _with_language({**payload, "model": payload.get("model") or p["model"]})
    wants_web = bool(payload.pop("web", False))
    web = p.get("webSearch") or {}
    if wants_web and web.get("enabled") and p.get("web"):
        try:
            response = _send(p, web_search.with_guidance(payload, web["max"]), web["max"])
            web_search.record(response)
            return response
        except RuntimeError as exc:
            # A model, region or account without search must not break the feature itself.
            if not re.search(r"error (400|403|404|422)\b", str(exc)):
                raise
            response = _send(p, payload)
            web_search.record_failure(str(exc))
            return response
    return _send(p, payload)


def _send(p: dict, payload: dict, searches: int = 0) -> dict:
    """One provider call; ``searches`` > 0 gives the model the provider's web search."""
    payload = dict(payload)
    if payload.get("temperature") is None and p.get("temperature") is not None:
        payload["temperature"] = p["temperature"]
    if p["kind"] == "anthropic":
        return _anthropic_chat(p, payload, searches)
    if p["id"] == "openrouter":
        from .openrouter_client import chat_completion
        if not searches:
            return chat_completion(payload, p["apiKey"], base=p["base"])
        payload["tools"] = [*(payload.get("tools") or []), {"type": "openrouter:web_search", "parameters": {
            "max_uses": searches, "max_results": 5, "max_total_results": 5 * searches}}]
        response = chat_completion(payload, p["apiKey"], base=p["base"], timeout=web_search.TIMEOUT_SECONDS)
        message = (response.get("choices") or [{}])[0].get("message") or {}
        return {**response, "sources": web_search.citations(message)}
    body = {k: v for k, v in payload.items() if k != "plugins"}  # OpenRouter-only extension
    if not p.get("files"):
        body["messages"] = [_inline_files_as_text(m) for m in body.get("messages") or []]
    try:
        return _http(f"{p['base']}/chat/completions", _openai_headers(p), body, "POST", p["label"])
    except RuntimeError as exc:
        # Some OpenAI-compatible servers reject response_format — retry once without it.
        if "response_format" in str(exc) and "response_format" in body:
            body.pop("response_format")
            return _http(f"{p['base']}/chat/completions", _openai_headers(p), body, "POST", p["label"])
        raise


def _inline_files_as_text(message: dict) -> dict:
    """Providers without document input get a note instead of a ``file`` part
    (images stay — every vision model takes data-URI image_url parts)."""
    content = message.get("content")
    if not isinstance(content, list):
        return message
    parts = []
    for part in content:
        if isinstance(part, dict) and part.get("type") == "file":
            name = (part.get("file") or {}).get("filename") or "plik"
            parts.append({"type": "text", "text": f"[Załącznik {name} pominięty — ten dostawca nie czyta plików PDF/dokumentów]"})
        else:
            parts.append(part)
    return {**message, "content": parts}


def _data_uri(uri: str) -> tuple[str, str]:
    head, _, data = uri.partition(",")
    mime = head.removeprefix("data:").split(";")[0] or "application/octet-stream"
    return mime, data


def _to_anthropic_content(content: Any) -> Any:
    if isinstance(content, str):
        return content
    out = []
    for part in content or []:
        kind = part.get("type")
        if kind == "text":
            out.append({"type": "text", "text": part.get("text") or ""})
        elif kind == "image_url":
            url = (part.get("image_url") or {}).get("url") or ""
            if url.startswith("data:"):
                mime, data = _data_uri(url)
                out.append({"type": "image", "source": {"type": "base64", "media_type": mime, "data": data}})
            else:
                out.append({"type": "image", "source": {"type": "url", "url": url}})
        elif kind == "file":
            mime, data = _data_uri((part.get("file") or {}).get("file_data") or "")
            if mime == "application/pdf":
                out.append({"type": "document", "source": {"type": "base64", "media_type": mime, "data": data}})
            else:
                import base64
                try:
                    text = base64.b64decode(data).decode("utf-8", errors="replace")
                except Exception:
                    text = ""
                out.append({"type": "text", "text": f"[{(part.get('file') or {}).get('filename')}]\n{text[:200_000]}"})
    return out


def _anthropic_chat(p: dict, payload: dict, searches: int = 0) -> dict:
    system = "\n\n".join(
        m["content"] if isinstance(m.get("content"), str) else json.dumps(m.get("content"))
        for m in payload.get("messages") or [] if m.get("role") == "system"
    )
    messages = [
        {"role": m["role"], "content": _to_anthropic_content(m.get("content"))}
        for m in payload.get("messages") or [] if m.get("role") in ("user", "assistant")
    ]
    if payload.get("response_format", {}).get("type") == "json_object":
        system = (system + "\n\nRespond with a single valid JSON object and nothing else.").strip()
    body = {
        "model": payload["model"],
        "max_tokens": min(int(payload.get("max_tokens") or 8192), 32000),
        "messages": messages,
    }
    if system:
        body["system"] = system
    if payload.get("temperature") is not None:
        body["temperature"] = min(max(float(payload["temperature"]), 0.0), 1.0)
    if searches:
        # The basic version works on every model and runs no code of its own.
        body["tools"] = [{"type": "web_search_20250305", "name": "web_search", "max_uses": searches}]
    resp = _anthropic_send(p, body, bool(searches))
    blocks = list(resp.get("content") or [])
    tokens = [resp.get("usage") or {}]
    # A long search pauses the turn; sending the answer back unchanged continues it.
    for _ in range(4):
        if resp.get("stop_reason") != "pause_turn":
            break
        body["messages"] = [*messages, {"role": "assistant", "content": blocks}]
        resp = _anthropic_send(p, body, True)
        blocks += resp.get("content") or []
        tokens.append(resp.get("usage") or {})
    # What the model says between searches is not part of the answer.
    last = max((i for i, b in enumerate(blocks) if b.get("type") == "web_search_tool_result"), default=-1)
    final = [b for b in blocks[last + 1:] if b.get("type") == "text"]
    text = "".join(b.get("text") or "" for b in final)
    cited = [c for b in final for c in b.get("citations") or []]
    # A failed search has one error object in place of the list of results.
    read = [r for b in blocks if b.get("type") == "web_search_tool_result" and isinstance(b.get("content"), list) for r in b["content"]]
    usage = {k: sum(int(u.get(k) or 0) for u in tokens) for k in ("input_tokens", "output_tokens")}
    return {
        "choices": [{
            "message": {"role": "assistant", "content": text},
            "finish_reason": "length" if resp.get("stop_reason") == "max_tokens" else "stop",
        }],
        "usage": {"prompt_tokens": usage.get("input_tokens"), "completion_tokens": usage.get("output_tokens")},
        "model": resp.get("model"),
        "sources": web_search.clean_sources(cited or read[:web_search.READ_PAGES]),
    }


def _anthropic_send(p: dict, body: dict, searching: bool = False) -> dict:
    url, headers = f"{p['base']}/messages", _anthropic_headers(p)
    timeout = web_search.TIMEOUT_SECONDS if searching else REQUEST_TIMEOUT_SECONDS
    try:
        return _http(url, headers, body, "POST", p["label"], timeout)
    except RuntimeError as exc:
        # Newer Claude models take no temperature.
        if "error 400" in str(exc) and "temperature" in str(exc) and "temperature" in body:
            body.pop("temperature")
            return _http(url, headers, body, "POST", p["label"], timeout)
        raise


# ── model lists ─────────────────────────────────────────────────────────────

def list_models(pid: str) -> list[dict]:
    p = provider_config(pid)
    if not p.get("base"):
        raise ValueError("Najpierw podaj adres endpointu tego dostawcy.")
    if p.get("noModelList"):
        return []
    if p["kind"] == "anthropic":
        data = _http(f"{p['base']}/models?limit=1000", _anthropic_headers(p), label=p["label"])
        items = [{"id": m["id"], "name": m.get("display_name") or m["id"], "inputModalities": ["text", "image", "file"]}
                 for m in data.get("data") or [] if m.get("id")]
    else:
        data = _http(f"{p['base']}/models", _openai_headers(p), label=p["label"])
        rows = data.get("data") if isinstance(data, dict) else data
        items = []
        for m in rows or []:
            mid = m.get("id") if isinstance(m, dict) else None
            if not mid:
                continue
            # Gemini's compat layer returns "models/gemini-…"; the chat endpoint wants the bare name.
            if pid == "google":
                mid = mid.removeprefix("models/")
            arch = m.get("architecture") or {}
            items.append({
                "id": mid,
                "name": m.get("name") or m.get("display_name") or mid,
                "contextLength": m.get("context_length") or m.get("context_window"),
                "inputModalities": arch.get("input_modalities", []),
            })
    items.sort(key=lambda m: m["id"])
    return items


def providers_overview(cfg: Optional[dict] = None) -> list[dict]:
    cfg = cfg if cfg is not None else get_ai_settings(mask_secret=False)
    out = []
    for pid, meta in PROVIDERS.items():
        p = provider_config(pid, cfg)
        out.append({
            "id": pid,
            "label": meta["label"],
            "kind": meta["kind"],
            "keyConfigured": bool(p["apiKey"]),
            "keyOptional": bool(meta.get("keyOptional")),
            "customBase": bool(meta.get("customBase")),
            "baseUrl": (cfg.get(base_setting(pid)) or "").strip(),
            "defaultBase": meta["base"],
            "docs": meta.get("docs"),
            "hint": meta.get("hint"),
            "ready": is_ready(p),
            "files": bool(meta.get("files")),
            "web": bool(meta.get("web")),
        })
    return out
