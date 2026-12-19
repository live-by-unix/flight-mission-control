# Aviation Mission Control

Live flight tracking, ADS-B telemetry, aviation weather, FAA operational alerts, and intelligent arrival-time estimation — deployed as a serverless app on Cloudflare Pages.

![status](https://img.shields.io/badge/status-production-brightgreen)

## Features

- **Live flight tracking** — search any IATA flight number (e.g. `DL452`)
- **ADS-B telemetry** — altitude, speed, vertical rate, attitude, transponder, GPS integrity via adsb.lol (airplanes.live used when `AIRPLANES_LIVE_API_KEY` is set — it now requires a key)
- **Interactive radar map** — Leaflet + Esri Dark Gray Canvas (keyless), aircraft heading-rotated marker, RainViewer precipitation overlay with playback
- **Aviation weather** — decoded METAR/TAF for departure and destination airports with flight categories
- **FAA NAS status** — ground stops, delay programs, closures for route airports
- **ETA engine** — wheels-down and gate-arrival estimates with transparent weather-spacing buffers, approach and taxi buffers
- **Cockpit telemetry grid** — four-group dense display of all raw ADS-B fields
- **Historical charts** — Chart.js plots of altitude, groundspeed, vertical rate, heading (real collected observations only)
- **Raw data inspector** — full provider JSON with syntax highlighting, search, copy, download
- **Aviation reference** — METAR/ADS-B/squawk/SFO operations guides

## Tech stack

- Cloudflare Pages (static frontend + Pages Functions API)
- Vanilla HTML/CSS/JS + Tailwind CDN
- Leaflet.js, Chart.js
- Node.js `node:test` for unit tests
- Wrangler CLI

## Project structure

```
public/           frontend (index.html, assets/css, assets/js)
functions/        Pages Functions (api/track, api/health, api/samples, _middleware)
  _lib/           shared provider fetch utilities
src/              shared calculation modules (used by functions AND tests)
tests/            node:test unit tests
docs: README.md, ARCHITECTURE.md, API_DOCS.md, DATA_DICTIONARY.md
```

## Prerequisites

- Node.js 18+
- A Cloudflare account (for deployment)
- An [AirLabs](https://airlabs.co) API key (free tier available)

## Local development

```bash
npm install
npm test                 # run unit tests
npm run dev              # wrangler pages dev public --port 8788
```

Create `.dev.vars` (gitignored) with your key:

```
AIRLABS_API_KEY=your_key_here
```

Verify:

```bash
curl http://localhost:8788/api/health
curl http://localhost:8788/api/track/DL452
```

## Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `AIRLABS_API_KEY` | `.dev.vars` / Pages secret | AirLabs flight data API |
| `AIRPLANES_LIVE_API_KEY` | optional | airplanes.live Pro key; adsb.lol is the default ADS-B source |

The key is **never** exposed to the frontend — all third-party calls happen inside Pages Functions.

## Deployment

```bash
# one-time project creation
npx wrangler pages project create flight-mission-control

# deploy
npm run deploy
```

Set the production secret:

```bash
npx wrangler pages secret put AIRLABS_API_KEY --project-name flight-mission-control
# choose Production environment when prompted (also add to Preview)
```

Production URL: `https://flight-mission-control.pages.dev`

## API

- `GET /api/health` — health check (no credentials)
- `GET /api/track/{FLIGHT}` — full flight data bundle
- `GET /api/samples` — sample flight list

See [API_DOCS.md](API_DOCS.md) for full schemas.

## ETA calculation overview

```
wheels-down ETA = now + (remainingNM / groundspeedKt × 60)
                + approach buffer (8 min)
                + weather spacing buffer (0–22 min, from destination METAR)
gate ETA        = wheels-down ETA + taxi-in buffer (8 min)
```

Estimates are **calculated values, never presented as official airline times**.

## Known limitations

- ADS-B telemetry comes from api.adsb.lol (free, keyless, v2 schema); airplanes.live is used only if `AIRPLANES_LIVE_API_KEY` is configured
- ADS-B coverage depends on receiver density; oceanic/remote flights may have no position
- Historical charts only cover the current browser session (no backend time-series store)
- METAR parsing is conservative; AviationWeather.gov structured JSON is preferred when present
- FAA NAS status XML parsing is field-tolerant; upstream schema changes may reduce detail
- ETA model is heuristic — it does not model ATC flow control programs directly

## Security notes

- `KEYS.txt`, `.dev.vars`, `.env*` are gitignored
- API keys only exist in Pages Function environment — never in client JS or responses
- Upstream requests have 8s timeouts; provider failures degrade gracefully
- Security headers set via `_middleware.js`

## License

BSD-3-Clause — see [LICENSE](LICENSE).
