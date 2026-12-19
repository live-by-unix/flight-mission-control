# Architecture

## Overview

Aviation Mission Control is a fully static frontend served by Cloudflare Pages, backed by Pages Functions that fan out to four aviation data providers and a shared calculation engine.

```mermaid
flowchart LR
    Browser[Browser SPA<br/>Leaflet + Chart.js]
    Pages[Cloudflare Pages]
    MW[_middleware.js<br/>security headers]
    Track[/api/track/:flight/]
    Health[/api/health/]
    Samples[/api/samples/]
    AL[AirLabs API]
    AB[adsb.lol / airplanes.live API]
    AW[AviationWeather.gov]
    FAA[FAA NAS Status]
    RV[RainViewer API]

    Browser --> Pages
    Pages --> MW --> Track
    Track -->|flight_iata + api_key| AL
    AL -->|hex / flight_icao| Track
    Track -->|parallel| AB
    Track -->|parallel| AW
    Track -->|parallel| FAA
    Browser -->|radar tiles direct| RV
```

## Frontend architecture

`public/index.html` is a single-page app with six tabs:

| Tab | Module(s) |
|---|---|
| Mission Control | `app.js` (ETA, route, map), `map.js` |
| Flight Tracking | `app.js` (schedule, FAA alerts) |
| Weather | `app.js` (METAR/TAF panels) |
| Telemetry | `telemetry.js`, `charts.js` |
| Raw Data | `app.js` (JSON inspector) |
| Aviation Reference | `glossary.js` |

State lives in `app.js`; each poll cycle re-renders all panels from the latest `/api/track` response. Telemetry history is kept in-memory in `charts.js` (max 240 points) — it resets on reload and is never fabricated.

Polling supports 15s / 60s / 15m / off, with a visible countdown, pause/resume, `visibilitychange` handling, and an in-flight request guard (`fetching` flag prevents overlap).

## Pages Functions architecture

```
functions/
  _middleware.js          # security headers, CORS for /api/*
  api/health.js           # liveness probe
  api/samples.js          # sample flight list
  api/track/[flight].js   # main endpoint
  _lib/providers.js       # fetchJson/fetchText with timeouts
  _lib/airlabs.js         # provider-specific fetchers
```

### Request lifecycle (`/api/track/:flight`)

1. **Validate** — `src/validation.js` normalizes (uppercase, strip spaces) and rejects bad input → HTTP 400.
2. **AirLabs** — required for flight identity (hex, icao callsign, schedule, airports). Missing key → 500. Flight not found → 404 if nothing else returns data.
3. **Parallel fan-out** — `Promise.all` over:
   - `api.adsb.lol` `/v2/icao/{hex}` → `/v2/callsign/{callsign}` (free, keyless); `api.airplanes.live` v2 is queried only when `AIRPLANES_LIVE_API_KEY` is configured (it requires a key as of 2026). Both share the same v2 schema.
   - AviationWeather.gov METAR + TAF for dep/arr ICAO (each airport independent)
   - FAA NAS Status airport-status XML
4. **Normalize** — resolve airport coords from `src/aviation.js`, compute route progress, wind components, flight phase, ETA.
5. **Respond** — single JSON envelope with `data`, `calculations`, `eta`, `providers` status map.

### Fault tolerance

Each provider call is wrapped in `settleResult()` — a rejected provider produces `{ok:false, error}` rather than failing the request. HTTP 200 is returned whenever any useful data exists; provider-level statuses (`success | partial | unavailable | rate_limited | error`) are reported per-source. The frontend renders `N/A` for missing fields and never fabricates telemetry.

### Timeouts & limits

- 8s `AbortController` timeout per upstream call
- `cf: { cacheTtl: 0 }` — live telemetry is never edge-cached
- Response `Cache-Control: no-store`

## Calculation engine (`src/`)

Pure ES modules shared between Functions and `node:test`:

- `calculations.js` — haversine, route progress, wind vector math, crab angle, flight-phase detection, ETA engine (weather spacing buffer, SFO capacity note)
- `weather.js` — conservative METAR/TAF parser, flight-category decoder, WX code table
- `aviation.js` — airport reference dataset (ICAO/IATA → coords)
- `validation.js` — flight-number normalization/validation

## Security boundaries

- `AIRLABS_API_KEY` exists only in `context.env` inside Functions; `.dev.vars` locally, encrypted Pages secret in production.
- `_middleware.js` sets `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`.
- Provider fetchers send a descriptive `User-Agent`; upstream response headers are never forwarded.
- `.gitignore` excludes `KEYS.txt`, `.dev.vars`, `.env*`, `node_modules`, `.wrangler`.

## Deployment

Cloudflare Pages project `flight-mission-control`, build output `public/`, Functions auto-discovered from `functions/`. Secrets configured per-environment (Production + Preview).
