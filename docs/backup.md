# Kopia zapasowa

Wszystkie dane instancji są w jednym folderze, `DATA_DIR` z `.env` (domyślnie `./storage`):

| W folderze | Co to jest |
|---|---|
| `data/travels.db` | baza: podróże, rekordy, użytkownicy, ustawienia |
| `data/secret.key` | klucz sesji i szyfrowania haseł do poczty i kluczy AI |
| `data/backups/` | kopie bazy robione przed migracjami i codziennie |
| `data/` (pozostałe) | bilety i załączniki rezerwacji |
| `assets/` | przesłane zdjęcia, ślady GPS, modele 3D |

Zdjęcia z biblioteki (`PHOTOS_DIR`) aplikacja tylko czyta i ich nie kopiuje, więc zabezpieczasz je osobno.

## Kopia całości

Zatrzymaj aplikację na czas kopiowania, żeby baza była spójna:

```bash
docker compose stop app
tar czf opentravels-$(date +%F).tar.gz storage
docker compose start app
```

Bez zatrzymywania wystarczy codzienna kopia bazy: **Panel → Moduły i serwer → Kopie bazy**.
Trafia do `data/backups/` i chroni przed złą zmianą, ale nie przed utratą dysku. Kopiuj więc
cały folder także poza serwer.

**Klucz jest częścią kopii.** Bez `secret.key` (albo tego samego `JWT_SECRET`) baza się otworzy,
ale zapisane hasła do poczty i klucze AI trzeba będzie wpisać od nowa.

## Odtworzenie

```bash
docker compose down
rm -rf storage && tar xzf opentravels-2026-12-12.tar.gz
docker compose up -d
```

Starszą kopię można odtworzyć na nowszej wersji aplikacji: przy starcie sama przeprowadzi
migracje i zrobi kopię przed nimi. Odwrotnie się nie da: nowsza baza na starszej wersji nie ruszy.

Jedną kopię bazy z `data/backups/` przywracasz, podmieniając `data/travels.db` przy zatrzymanej
aplikacji.

---

# Backups (English)

Everything is in `DATA_DIR` (`./storage` by default): the database `data/travels.db`, the key
`data/secret.key`, database copies in `data/backups/`, tickets in `data/` and uploads (photos, GPS tracks) in `assets/`.
Stop the app, archive the folder, start it again (commands above). Keep the key with the copy:
without it, saved mailbox passwords and AI keys must be entered again. To restore, stop the app,
replace the folder and start it; an older copy is migrated automatically on start.
