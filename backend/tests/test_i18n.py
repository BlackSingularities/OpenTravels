from app import i18n


def _in(lang, fn, *args):
    token = i18n.language.set(lang)
    try:
        return fn(*args)
    finally:
        i18n.language.reset(token)


def test_finished_sentences_are_recognised():
    assert _in("en", i18n.translate, "Plik za duży (max 20 MB)") == "The file is too large (max 20 MB)"
    assert _in("en", i18n.translate, "Najczęstsze miesiące wyjazdów: maj, grudzień.") == "Most common travel months: May, December."
    assert _in("en", i18n.translate, "Chorwacja 2025") == "Chorwacja 2025"
    assert _in("pl", i18n.translate, "Plik nie istnieje") == "Plik nie istnieje"


def test_errors_follow_the_client_language(client):
    body = {"username": "nobody", "password": "wrong-password"}
    answer = client.post("/api/auth/login", json=body, headers={"Accept-Language": "en"})
    assert answer.json()["detail"] == "Wrong user name or password"
    answer = client.post("/api/auth/login", json=body, headers={"Accept-Language": "pl"})
    assert answer.json()["detail"] == "Nieprawidłowa nazwa użytkownika lub hasło"
