"""AI provider layer: slot resolution, adapters and per-provider settings."""
import pytest
from fastapi.testclient import TestClient

from app.services import ai_providers as ap


def _cfg(**kw):
    return lambda mask_secret=False: kw


def test_unconfigured_provider_raises(monkeypatch):
    monkeypatch.setattr(ap, "get_ai_settings", _cfg(ai_main_provider="openai", ai_openrouter_model="gpt-x"))
    with pytest.raises(ValueError):
        ap.resolve()


def test_local_provider_needs_no_key(monkeypatch):
    monkeypatch.setattr(ap, "get_ai_settings", _cfg(ai_main_provider="ollama", ai_openrouter_model="llama3.2"))
    with pytest.raises(ValueError):  # address not confirmed yet
        ap.resolve()
    monkeypatch.setattr(ap, "get_ai_settings", _cfg(ai_main_provider="ollama", ai_openrouter_model="llama3.2",
                                                     ai_ollama_base_url="http://192.168.1.20:11434/v1/"))
    r = ap.resolve()
    assert r["base"] == "http://192.168.1.20:11434/v1" and r["apiKey"] == ""


def test_openai_compatible_drops_openrouter_extensions(monkeypatch):
    sent = {}

    def fake_http(url, headers, payload=None, method="GET", label="AI", timeout=0):
        sent.update(url=url, headers=headers, payload=payload)
        return {"choices": [{"message": {"content": "{}"}}]}

    monkeypatch.setattr(ap, "_http", fake_http)
    p = {**ap.PROVIDERS["mistral"], "id": "mistral", "apiKey": "m-key", "model": "mistral-large", "temperature": 0.2}
    ap.chat(p, {"messages": [{"role": "user", "content": [
        {"type": "text", "text": "hej"},
        {"type": "file", "file": {"filename": "a.pdf", "file_data": "data:application/pdf;base64,AAAA"}},
    ]}], "plugins": [{"id": "file-parser"}], "max_tokens": 100})
    assert sent["url"] == "https://api.mistral.ai/v1/chat/completions"
    assert sent["headers"]["Authorization"] == "Bearer m-key"
    assert "plugins" not in sent["payload"] and sent["payload"]["model"] == "mistral-large"
    assert sent["payload"]["messages"][0]["content"][1]["type"] == "text"  # PDF replaced by a note


def test_anthropic_adapter_converts_both_ways(monkeypatch):
    sent = {}

    def fake_http(url, headers, payload=None, method="GET", label="AI", timeout=0):
        sent.update(url=url, headers=headers, payload=payload)
        return {"content": [{"type": "text", "text": '{"ok": true}'}], "stop_reason": "max_tokens",
                "usage": {"input_tokens": 10, "output_tokens": 5}, "model": "claude-x"}

    monkeypatch.setattr(ap, "_http", fake_http)
    p = {**ap.PROVIDERS["anthropic"], "id": "anthropic", "apiKey": "sk-ant", "model": "claude-x", "temperature": 1.5}
    out = ap.chat(p, {
        "messages": [
            {"role": "system", "content": "Jesteś asystentem."},
            {"role": "user", "content": [
                {"type": "text", "text": "Opisz"},
                {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64,QUJD"}},
                {"type": "file", "file": {"filename": "b.pdf", "file_data": "data:application/pdf;base64,UERG"}},
            ]},
        ],
        "response_format": {"type": "json_object"}, "max_tokens": 64000,
    })
    body = sent["payload"]
    assert sent["url"].endswith("/v1/messages") and sent["headers"]["x-api-key"] == "sk-ant"
    assert body["max_tokens"] == 32000 and body["temperature"] == 1.0
    assert "JSON" in body["system"]
    kinds = [c["type"] for c in body["messages"][0]["content"]]
    assert kinds == ["text", "image", "document"]
    assert body["messages"][0]["content"][1]["source"]["media_type"] == "image/jpeg"
    assert out["choices"][0]["message"]["content"] == '{"ok": true}'
    assert out["choices"][0]["finish_reason"] == "length"


def test_settings_store_provider_keys_encrypted(client: TestClient, admin_token: str):
    h = {"Authorization": f"Bearer {admin_token}"}
    r = client.put("/api/settings/ai", headers=h, json={
        "ai_main_provider": "anthropic", "ai_openrouter_model": "claude-x",
        "providers": {"anthropic": {"apiKey": "sk-ant-secret"}, "custom": {"baseUrl": "http://vllm.local:8000/v1"}},
    })
    assert r.status_code == 200, r.text
    got = client.get("/api/settings/ai", headers=h).json()
    rows = {p["id"]: p for p in got["providers"]}
    assert rows["anthropic"]["keyConfigured"] and rows["anthropic"]["ready"]
    assert rows["custom"]["baseUrl"] == "http://vllm.local:8000/v1" and rows["custom"]["ready"]
    assert "sk-ant-secret" not in r.text + str(got)
    from app.database import db
    with db() as conn:
        stored = conn.execute("SELECT value FROM app_settings WHERE key='ai_anthropic_api_key'").fetchone()[0]
    assert stored.startswith("enc:v1:")
    assert ap.resolve()["apiKey"] == "sk-ant-secret"
    bad = client.put("/api/settings/ai", headers=h, json={"ai_main_provider": "nope"})
    assert bad.status_code == 400
    # Put the main slot back so other tests see the default provider.
    client.put("/api/settings/ai", headers=h, json={"ai_main_provider": "openrouter", "ai_openrouter_model": "test/model"})
