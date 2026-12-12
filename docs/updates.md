# Aktualizacje

Raz dziennie serwer sprawdza listę wydań aplikacji. Administrator widzi nową wersję
i listę zmian w **Panel → Moduły i serwer → Aktualizacje**. Sprawdzanie można tam wyłączyć.
Serwer nie wysyła przy tym żadnych danych.

## Docker Compose

```bash
docker compose pull
docker compose up -d
```

Przed zmianą bazy aplikacja sama robi jej kopię w `DATA_DIR/data/backups`.

## Przycisk „Aktualizuj”

Aplikacja nie może podmienić własnego kontenera. Robi to drugi, mały kontener `updater`:

```bash
COMPOSE_PROFILES=updater   # dopisz w .env
docker compose up -d       # uruchom w folderze z docker-compose.yml
```

**Uwaga:** ten kontener ma dostęp do Dockera, czyli w praktyce pełną kontrolę nad serwerem.
Dlatego domyślnie jest wyłączony. Nie ma dostępu do sieci, a od aplikacji przyjmuje wyłącznie
numer wersji, zapisany w pliku.

Po kliknięciu pobiera nową wersję, zatrzymuje aplikację, kopiuje bazę i uruchamia nową wersję.
Gdy ta w ciągu 4 minut nie odpowie poprawnie, przywraca poprzednią razem z bazą. Wersję
zapisuje w `.env` jako `APP_VERSION`.

Przycisk wymaga Linuksa i obrazu z rejestru. Przy budowaniu ze źródeł zostaje
`git pull` i `docker compose up -d --build`.

## NAS ze sklepem z aplikacjami

Unraid, CasaOS i Synology aktualizują kontenery własnym mechanizmem.

## Telefon

Serwer pobiera nową wersję aplikacji na Androida, sprawdza sumę SHA-256 i podaje ją telefonom.
Wersji wymagającej nowszego serwera nie pobierze, dopóki serwer nie zostanie zaktualizowany.
