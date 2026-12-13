"""Web search of AI calls: asked for only where it may be used, never in the way of an answer."""
import json

import pytest

from app.services import ai_providers as ap
from app.services import openrouter_client as orc
from app.services import web_search

ASK = {"messages": [{"role": "system", "content": "Zwróć JSON."}, {"role": "user", "content": "O której otwierają?"}],
       "max_tokens": 100, "response_format": {"type": "json_object"}}


def _provider(pid, enabled=True, limit=3):
    return {**ap.PROVIDERS[pid], "id": pid, "apiKey": "k", "model": "m", "temperature": 0.2,
            "webSearch": {"enabled": enabled, "max": limit}}


@pytest.fixture
def openrouter(monkeypatch):
    sent = []

    def fake(url, api_key=None, payload=None, method="GET", timeout=0):
        sent.append({**payload, "_timeout": timeout})
        return {"choices": [{"message": {"content": "{}", "annotations": [
            {"type": "url_citation", "url_citation": {"url": "https://muzeum.pl/godziny", "title": "Godziny"}},
            {"type": "url_citation", "url_citation": {"url": "https://muzeum.pl/godziny", "title": "Godziny"}},
            {"type": "url_citation", "url_citation": {"url": "https://inne.pl", "title": "Inne", "uncited": True}},
            {"type": "url_citation", "url_citation": {"url": "javascript:alert(1)", "title": "x"}}]}}]}
    monkeypatch.setattr(orc, "json_request", fake)
    return sent


def test_openrouter_gets_the_tool_and_returns_cited_pages(openrouter):
    with web_search.collecting() as found:
        ap.chat(_provider("openrouter", limit=2), {**ASK, "web": True})
    body = openrouter[0]
    assert body["tools"] == [{"type": "openrouter:web_search", "parameters": {"max_uses": 2, "max_results": 5, "max_total_results": 10}}]
    assert "web" not in body and body["_timeout"] == web_search.TIMEOUT_SECONDS
    assert "Do NOT search" in body["messages"][0]["content"] and "at most 2" in body["messages"][0]["content"]
    assert found.sources == [{"url": "https://muzeum.pl/godziny", "title": "Godziny"}] and not found.failed


@pytest.mark.parametrize("provider,payload", [
    (_provider("openrouter", enabled=False), {**ASK, "web": True}),
    (_provider("openrouter"), ASK),
    (_provider("openrouter"), {**ASK, "web": False}),
])
def test_no_tool_when_off_or_not_asked_for(openrouter, provider, payload):
    ap.chat(provider, payload)
    assert "tools" not in openrouter[0] and "web" not in openrouter[0]
    assert openrouter[0]["messages"][0]["content"] == "Zwróć JSON."


def test_refused_search_still_answers(monkeypatch):
    sent = []

    def fake(url, api_key=None, payload=None, method="GET", timeout=0):
        sent.append(payload)
        if "tools" in payload:
            raise RuntimeError("OpenRouter error 404: No endpoints found that support tool use")
        return {"choices": [{"message": {"content": "{}"}}]}
    monkeypatch.setattr(orc, "json_request", fake)
    with web_search.collecting() as found:
        out = ap.chat(_provider("openrouter"), {**ASK, "web": True})
    assert out["choices"] and len(sent) == 2 and "Do NOT search" not in sent[1]["messages"][0]["content"]
    assert found.failed and found.sources == []


def test_other_errors_are_not_hidden(monkeypatch):
    sent = []

    def fake(*a, **k):
        sent.append(1)
        raise RuntimeError("OpenRouter error 401: bad key")
    monkeypatch.setattr(orc, "json_request", fake)
    with pytest.raises(RuntimeError, match="401"):
        ap.chat(_provider("openrouter"), {**ASK, "web": True})
    assert len(sent) == 1


def test_provider_without_search_answers_normally(monkeypatch):
    sent = []
    monkeypatch.setattr(ap, "_http", lambda url, h, body=None, *a, **k: sent.append(body) or {"choices": [{"message": {"content": "{}"}}]})
    ap.chat(_provider("mistral"), {**ASK, "web": True})
    assert "tools" not in sent[0] and "web" not in sent[0]


def _result(url):
    return {"type": "web_search_tool_result", "tool_use_id": "s", "content": [
        {"type": "web_search_result", "url": url, "title": "Strona", "encrypted_content": "x"}]}


def test_anthropic_continues_a_paused_search(monkeypatch):
    answers = [
        {"stop_reason": "pause_turn", "usage": {"input_tokens": 10, "output_tokens": 2}, "content": [
            {"type": "text", "text": "Sprawdzę {godziny}."}, _result("https://a.pl/1")]},
        {"stop_reason": "end_turn", "usage": {"input_tokens": 20, "output_tokens": 5}, "content": [
            {"type": "text", "text": '{"reply": "Od '},
            {"type": "text", "text": '9:00"}', "citations": [{"url": "https://a.pl/1", "title": "Strona"}]}]},
    ]
    sent = []

    def fake(url, headers, body=None, *a, **k):
        sent.append(json.loads(json.dumps(body)))
        return answers[len(sent) - 1]
    monkeypatch.setattr(ap, "_http", fake)
    out = ap.chat(_provider("anthropic"), {**ASK, "web": True})
    assert sent[0]["tools"] == [{"type": "web_search_20250305", "name": "web_search", "max_uses": 3}]
    assert sent[1]["messages"][-1] == {"role": "assistant", "content": answers[0]["content"][:2]}
    assert out["choices"][0]["message"]["content"] == '{"reply": "Od 9:00"}'
    assert out["usage"] == {"prompt_tokens": 30, "completion_tokens": 7}
    assert out["sources"] == [{"url": "https://a.pl/1", "title": "Strona"}]


def test_anthropic_failed_search_and_uncited_pages(monkeypatch):
    content = [{"type": "web_search_tool_result", "content": {"type": "web_search_tool_result_error", "error_code": "unavailable"}},
               _result("https://b.pl"), {"type": "text", "text": "{}"}]
    monkeypatch.setattr(ap, "_http", lambda *a, **k: {"stop_reason": "end_turn", "content": content})
    out = ap.chat(_provider("anthropic"), {**ASK, "web": True})
    assert [s["url"] for s in out["sources"]] == ["https://b.pl"]


def test_anthropic_model_without_temperature(monkeypatch):
    sent = []

    def fake(url, headers, body=None, *a, **k):
        sent.append(dict(body))
        if "temperature" in body:
            raise RuntimeError("Anthropic (Claude) error 400: temperature is not supported for this model")
        return {"stop_reason": "end_turn", "content": [{"type": "text", "text": "{}"}]}
    monkeypatch.setattr(ap, "_http", fake)
    assert ap.chat(_provider("anthropic"), ASK)["choices"][0]["message"]["content"] == "{}"
    assert len(sent) == 2


def test_setting_is_off_until_turned_on(client, admin_token):
    h = {"Authorization": f"Bearer {admin_token}"}
    got = client.get("/api/settings/ai", headers=h).json()
    assert got["ai_web_search"] is False and got["ai_web_search_max"] == 3
    assert {p["id"] for p in got["providers"] if p["web"]} == {"openrouter", "anthropic"}
    assert client.put("/api/settings/ai", headers=h, json={"ai_web_search": True, "ai_web_search_max": 5}).status_code == 200
    got = client.get("/api/settings/ai", headers=h).json()
    assert got["ai_web_search"] is True and got["ai_web_search_max"] == 5
    assert client.put("/api/settings/ai", headers=h, json={"ai_web_search_max": 50}).status_code == 422
    client.put("/api/settings/ai", headers=h, json={"ai_web_search": False, "ai_web_search_max": 3})


@pytest.mark.parametrize("incoming,expected", [(None, True), ({"instructions": "x", "context": {}}, False)])
def test_mail_is_read_without_the_web(client, admin_token, monkeypatch, incoming, expected):
    import asyncio

    from app.services import ai_editor_service as editor
    seen = {}
    monkeypatch.setattr(ap, "resolve", lambda f="main": _provider("openrouter"))
    monkeypatch.setattr(ap, "chat", lambda p, body: seen.update(body) or {"choices": [{"message": {"content": "{}"}}]})
    asyncio.run(editor.create_ai_draft(1, "auto", None, "tekst", "replace", [], incoming=incoming))
    assert seen["web"] is expected
