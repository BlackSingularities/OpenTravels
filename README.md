# OpenTravels

A self-hosted travel journal for one person, a household or a small group. It keeps every trip
day by day: stays, flights, trains and drives, what you did and bought, photos and GPS tracks,
with costs counted in your own currency.

**[Polski opis →](README.pl.md)**

![Trip overview](docs/images/en/overview.webp)

## What it does

- **Trips day by day.** Timeline, map, costs per day and a closing receipt for every trip.
- **Bookings by e-mail.** Forward a confirmation to your instance; the details land in a pool of
  changes you accept or reject. Works with IMAP (Gmail, Outlook, any server).
- **Photos without copying.** Point it at a folder or a read-only NAS share. Dates come from EXIF,
  places from GPS or from the trip itself.
- **Plan before, summary after.** A day-by-day plan built from your notes and bookings, and a
  factual write-up once you are back.
- **Android app.** Pairs with a QR code, records a GPS track all day, reminds you about check-in.
- **AI is optional.** Bring your own provider: OpenRouter, OpenAI, Anthropic, Gemini, Mistral,
  local Ollama or LM Studio and others. Without a key the AI features simply stay hidden.
- **Polish and English**, with any main currency (rates from the NBP table, cross rates included).

Try the guided tour on the login page of any instance (**Watch the tour**). It runs entirely in the
browser on sample data.

<p>
  <img src="docs/images/en/journey.webp" width="32%" alt="Timeline">
  <img src="docs/images/en/plan.webp" width="32%" alt="Plan">
  <img src="docs/images/en/dashboard.webp" width="32%" alt="Dashboard">
</p>

## Install

You need Docker with Compose.

```bash
mkdir opentravels && cd opentravels
curl -O https://raw.githubusercontent.com/BlackSingularities/OpenTravels/master/docker-compose.yml
curl -o .env https://raw.githubusercontent.com/BlackSingularities/OpenTravels/master/.env.example
docker compose up -d
```

Open `http://<server>:8080`. The first visit starts a short setup: the administrator account,
the language, the main currency and the modules you want. Every setting in `.env` is optional and
explained there.

Ready-made templates: [Unraid](deploy/unraid/opentravels.xml), [CasaOS](deploy/casaos/docker-compose.yml),
[Synology](docs/synology.md).

Images are published for `linux/amd64` and `linux/arm64` (Raspberry Pi 4/5, most ARM NAS units).

## Update

```bash
docker compose pull && docker compose up -d
```

The app copies its database before any schema change. An optional one-click update button for the
administrator is described in [docs/updates.md](docs/updates.md).

## Back up

Everything lives in one folder, `DATA_DIR` (`./storage` by default): the database, uploads, GPS
tracks and the secret key. Copy that folder. Details and restoring: [docs/backup.md](docs/backup.md).

## More

- [Photo library and NAS](docs/library.md)
- [Own routing server](docs/routing.md)
- [Updates](docs/updates.md)
- [Security policy](SECURITY.md)
- [Third-party licences](docs/licenses.md)

## Licence

[GNU AGPL-3.0](LICENSE). If you run a modified version for other people, offer them its source.
