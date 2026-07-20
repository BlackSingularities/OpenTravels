# Route finder (car / train / metro → GPX)

The transport editor can compute a route between a transport record's **from** and
**to** coordinates (plus optional waypoints clicked on the map) and save it as the
record's GPX track. It powers the "Wyznacz trasę" panel in the GPX section of car
trips and other transports.

- **Car** → road routing.
- **Train / Metro** → follows railway / subway tracks.
- **Bike** → cycle routing.

The result is a **route line + distance** on the map (not a timetable — departure
times live on the transport record itself).

## How it works

```
Frontend RouteFinder → POST /api/routing/preview     → geometry + distance (map preview)
                     → POST /api/routing/gpx/{type}/{id} → BRouter → GPX → gpxUrl on the record
```

The backend proxies [BRouter](https://github.com/abrensch/brouter). Mode → profile:

| Mode  | BRouter profile |
|-------|-----------------|
| car   | `car-fast`      |
| train | `rail`          |
| metro | `rail`          |
| bike  | `trekking`      |
| walk  | `hiking-beta`   |

## Engine configuration

Set via the `BROUTER_URL` environment variable (backend):

- **Default:** `https://brouter.de/brouter` — the public instance. Works out of the
  box, but rate-limits long computations (a watchdog kills routes taking > ~2 s),
  so long / international routes may fail.
- **Self-hosted (recommended for long routes):**
  `http://brouter:17777/brouter` — no limits, no external dependency.

## Self-hosting BRouter

See [`docker-compose.brouter.yml`](../docker-compose.brouter.yml) for the full,
commented recipe. In short:

1. Build the image once:
   ```bash
   git clone --depth 1 https://github.com/abrensch/brouter
   cd brouter && docker build -t brouter:latest .
   ```
2. Download `.rd5` segment tiles for your regions into `./persist/brouter/segments4/`
   from <https://brouter.de/brouter/segments4/> (5°×5° tiles, e.g. `E20_N50.rd5`
   for Poland, `W80_N40.rd5` for Toronto, `E135_N35.rd5` for Japan).
3. In `.env`: `BROUTER_URL=http://brouter:17777/brouter`
4. Start it with the app:
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.brouter.yml up -d
   ```

The service is not exposed to the host; the backend reaches it over the shared
`webproxy` network. If a point is far from a routable way BRouter returns an
"island" error — nudge the coordinate closer to the road/tracks or add a waypoint.
