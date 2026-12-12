# Security policy

## Reporting a vulnerability

Please do not open a public issue. Use **Security → Report a vulnerability** on the repository
page (GitHub private vulnerability reporting). Describe what an attacker can do, the version and
the steps to reproduce.

You will get an answer within 7 days. A fix is released as a new version; the release notes say
what was fixed once most instances could update.

## Supported versions

Only the latest release gets fixes. Update with `docker compose pull && docker compose up -d`.

## What the app does to protect your data

- Passwords are hashed with bcrypt; API keys and mailbox passwords are encrypted with the
  instance key (`DATA_DIR/data/secret.key`, or `JWT_SECRET`).
- Every media URL is signed and expires after an hour.
- The photo library is mounted read-only and every path must resolve inside `LIBRARY_ROOTS`.
- The optional updater container controls Docker; it is off unless you enable it
  (`COMPOSE_PROFILES=updater`) and has no network access.
- The server sends nothing anywhere unless you turn a feature on: update checks, AI providers,
  mail, geocoding and weather are each listed in the administrator panel.

---

# Zgłaszanie błędów bezpieczeństwa

Nie zakładaj publicznego zgłoszenia. Użyj **Security → Report a vulnerability** na stronie
repozytorium. Opisz, co może zrobić atakujący, wersję i kroki. Odpowiedź przyjdzie w ciągu 7 dni,
poprawka wyjdzie jako nowa wersja. Poprawki dostaje tylko najnowsze wydanie.
