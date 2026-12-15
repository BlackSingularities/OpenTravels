# Third-party licences

OpenTravels is released under the GNU AGPL-3.0. Everything it ships with is compatible with that
licence; the list below is checked before each release.

## Web app (bundled into the image)

| Package | Licence |
|---|---|
| React, React DOM, React Router | MIT |
| TanStack Query | MIT |
| Leaflet | BSD-2-Clause |
| leaflet-rotate | GPL-3.0 (may be combined with AGPL-3.0, section 13) |
| Recharts | MIT |
| Zustand, Axios, clsx, date-fns, exifr, uqr | MIT |
| flag-icons (country flags) | MIT |
| Archivo (font, via Fontsource) | SIL Open Font License 1.1 |
| Lucide (part of the icon set) | ISC, text in `frontend/public/licenses/lucide.txt` |

The map bindings (`src/lib/leaflet-react.tsx`) and the rest of the icon set are part of this
project. React bindings for Leaflet from npm are not used: their Hippocratic licence is not an
open-source licence and cannot be combined with the AGPL.

## Server

FastAPI, Starlette, Pydantic, Uvicorn, python-jose, bcrypt, python-multipart, python-dotenv,
Pillow, pillow-heif, slowapi, Sentry SDK, timezonefinder: MIT, BSD or Apache-2.0 (HPND for
Pillow). pypdfium2 (PDF thumbnails): Apache-2.0 or BSD-3-Clause, with PDFium under
BSD-3-Clause. PyAV (video frames and metadata): BSD-3-Clause, with the LGPL
FFmpeg libraries its wheels carry. certifi: MPL-2.0. tzdata: Apache-2.0.

## Services used at run time

None of them is bundled. Each is contacted only when the feature that needs it is used.

| Service | Used for | Terms |
|---|---|---|
| Esri World Street Map, Light/Dark Gray, Imagery, Terrain, Ocean | map tiles (default) | Esri terms of use; attribution shown on the map |
| OpenStreetMap, OpenStreetMap France (HOT), OpenTopoMap | optional map tiles | ODbL data, tile usage policies of each server |
| Nominatim | place names | OSM Foundation usage policy (1 request/s, identified client) |
| BRouter (`brouter.de` or your own) | route snapping | MIT software; public server for light use |
| Open-Meteo | weather and climate | CC BY 4.0 |
| REST Countries, Wikipedia, Wikivoyage, Overpass | trip context | MPL-2.0 / CC BY-SA / ODbL |
| NBP exchange-rate table | currency conversion | public data of Narodowy Bank Polski |

Heavy users of the public tile and routing servers should run their own (see
[docs/routing.md](routing.md)) or switch the map to a provider they have an account with.
