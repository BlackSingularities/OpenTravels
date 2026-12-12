# OpenTravels

Dziennik podróży na własnym serwerze, dla jednej osoby, domu albo małej grupy. Każda podróż
dzień po dniu: noclegi, loty, pociągi i trasy samochodem, co robiliście i kupiliście, zdjęcia
i ślady GPS, a koszty w Twojej walucie.

**[English →](README.md)**

![Przegląd podróży](docs/images/pl/overview.webp)

## Co potrafi

- **Podróż dzień po dniu.** Oś czasu, mapa, koszty każdego dnia i rachunek na koniec podróży.
- **Rezerwacje z maila.** Przekaż potwierdzenie na adres swojej instancji. Dane trafiają do puli
  zmian, które akceptujesz albo odrzucasz. Działa przez IMAP (Gmail, Outlook, dowolny serwer).
- **Zdjęcia bez kopiowania.** Wskaż folder albo udział NAS tylko do odczytu. Daty pochodzą z EXIF,
  miejsca z GPS albo z samej podróży.
- **Plan przed, podsumowanie po.** Plan dzień po dniu z notatek i rezerwacji oraz rzeczowe
  podsumowanie po powrocie.
- **Aplikacja na Androida.** Parowanie kodem QR, zapis śladu GPS przez cały dzień, przypomnienia
  o odprawie.
- **AI jest opcjonalne.** Własny dostawca: OpenRouter, OpenAI, Anthropic, Gemini, Mistral, lokalna
  Ollama albo LM Studio i inni. Bez klucza funkcje AI są po prostu ukryte.
- **Polski i angielski**, dowolna waluta główna (kursy z tabeli NBP, także krzyżowe).

Na stronie logowania każdej instancji jest **Obejrzyj prezentację**. Działa w całości
w przeglądarce, na przykładowych danych.

<p>
  <img src="docs/images/pl/journey.webp" width="32%" alt="Oś czasu">
  <img src="docs/images/pl/plan.webp" width="32%" alt="Plan">
  <img src="docs/images/pl/dashboard.webp" width="32%" alt="Pulpit">
</p>

## Instalacja

Potrzebny jest Docker z Compose.

```bash
mkdir opentravels && cd opentravels
curl -O https://raw.githubusercontent.com/BlackSingularities/OpenTravels/master/docker-compose.yml
curl -o .env https://raw.githubusercontent.com/BlackSingularities/OpenTravels/master/.env.example
docker compose up -d
```

Otwórz `http://<serwer>:8080`. Pierwsza wizyta uruchamia krótki kreator: konto administratora,
język, waluta główna i moduły. Każde ustawienie w `.env` jest opcjonalne i tam opisane.

Gotowe szablony: [Unraid](deploy/unraid/opentravels.xml), [CasaOS](deploy/casaos/docker-compose.yml),
[Synology](docs/synology.md).

Obrazy są dla `linux/amd64` i `linux/arm64` (Raspberry Pi 4/5, większość NAS-ów na ARM).

## Aktualizacja

```bash
docker compose pull && docker compose up -d
```

Przed każdą zmianą bazy aplikacja robi jej kopię. Przycisk „Aktualizuj” w panelu administratora
opisuje [docs/updates.md](docs/updates.md).

## Kopia zapasowa

Wszystko jest w jednym folderze `DATA_DIR` (domyślnie `./storage`): baza, przesłane pliki, ślady
GPS i klucz. Skopiuj ten folder. Szczegóły i odtwarzanie: [docs/backup.md](docs/backup.md).

## Więcej

- [Biblioteka zdjęć i NAS](docs/library.md)
- [Własny serwer tras](docs/routing.md)
- [Aktualizacje](docs/updates.md)
- [Zgłaszanie błędów bezpieczeństwa](SECURITY.md)
- [Licencje użytych bibliotek](docs/licenses.md)

## Licencja

[GNU AGPL-3.0](LICENSE). Jeśli udostępniasz innym zmienioną wersję, udostępnij im też jej kod.
