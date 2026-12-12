"""English output for texts that reach the user: errors, e-mails and AI answers."""
from app import i18n
from app.services import ai_providers, email_service


def _en():
    return i18n.language.set("en")


def test_filled_in_errors_translate():
    token = _en()
    try:
        assert i18n.translate("Plik za duży (max 20 MB)").endswith("(max 20 MB)")
        assert "duży" not in i18n.translate("Plik za duży (max 20 MB)")
        assert i18n.translate("c3: nieobsługiwana sekcja „hotel”.") == "c3: unsupported section “hotel”."
        assert i18n.translate("Typowy wyjazd trwa około 9 dni.") == "A typical trip lasts about 9 days."
    finally:
        i18n.language.reset(token)


def test_email_layout_follows_language_and_escapes():
    token = _en()
    try:
        html = email_service._html_email("S", "<b>x</b>", "<p>y</p>", "Go", "https://a.test/?a=1&b=2")
    finally:
        i18n.language.reset(token)
    assert 'lang="en"' in html and "OpenTravels" in html and "Travels 2.0" not in html
    assert "a=1&amp;b=2" in html


def test_ai_answers_in_english_only_when_asked():
    payload = {"messages": [{"role": "system", "content": "Piszesz po polsku."}, {"role": "user", "content": "x"}]}
    token = i18n.language.set("pl")
    try:
        assert ai_providers._with_language(payload) is payload
    finally:
        i18n.language.reset(token)
    token = _en()
    try:
        out = ai_providers._with_language(payload)
    finally:
        i18n.language.reset(token)
    assert out["messages"][0]["content"].endswith(ai_providers.ENGLISH_OUTPUT)
    assert len(out["messages"]) == 2


def test_every_t_call_has_an_english_text():
    import pathlib
    import re
    from app.translations_en import EN
    missing = []
    for path in pathlib.Path(__file__).parents[1].joinpath("app").rglob("*.py"):
        source = path.read_text(encoding="utf-8")
        for match in re.finditer(r'\bt\(\s*((?:"[^"]*"\s*)+)', source):
            text = "".join(re.findall(r'"([^"]*)"', match.group(1)))
            if text and text not in EN:
                missing.append(f"{path.name}: {text}")
    assert not missing
