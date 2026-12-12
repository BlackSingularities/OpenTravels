# Synology (Container Manager)

DSM 7.2 lub nowszy, pakiet **Container Manager**, procesor x86-64 albo ARM64.

1. **File Station:** utwórz folder `docker/opentravels`. Zdjęcia mogą zostać tam, gdzie są,
   np. w `photo`.
2. **Container Manager → Projekt → Utwórz.** Nazwa `opentravels`, ścieżka `docker/opentravels`,
   źródło „Utwórz docker-compose.yml” i wklej:

   ```yaml
   services:
     app:
       image: ghcr.io/blacksingularities/opentravels:latest
       container_name: opentravels
       restart: unless-stopped
       ports:
         - "8080:8000"
       environment:
         APP_BASE_URL: http://diskstation:8080
       volumes:
         - ./storage:/data
         - /volume1/photo:/library:ro
   ```

3. Zakończ kreator. Po chwili otwórz `http://<adres NAS>:8080`. Pierwsza wizyta uruchamia
   konfigurację instancji.

**Aktualizacja:** Container Manager → Projekt → `opentravels` → Akcja → Build (pobiera nowy
obraz i uruchamia go ponownie). Przycisk „Aktualizuj” z panelu aplikacji na Synology nie działa.

**Kopia:** Hyper Backup folderu `docker/opentravels/storage` ([docs/backup.md](backup.md)).

---

**English.** Install Container Manager, create a project in `docker/opentravels` with the compose
file above, open `http://<NAS>:8080`. Update with Project → Action → Build. Back up
`docker/opentravels/storage` with Hyper Backup.
