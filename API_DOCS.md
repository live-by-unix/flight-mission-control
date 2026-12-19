# API Documentation

Base URL (production): `https://flight-mission-control.pages.dev`

All endpoints are `GET`, return JSON, and send `Access-Control-Allow-Origin: *`.
Live-data endpoints send `Cache-Control: no-store`.

---

## GET /api/health

Liveness probe. Reveals no credentials or internals.

**Response 200**
```json
{ "status": "ok", "service": "aviation-mission-control", "version": "1.0.0", "timestamp": "2026-12-19T20:00:00Z" }
```

## GET /api/samples

Returns suggested flights for the quick-pick UI. Cached 1h.

**Response 200**
```json
{ "samples": [{ "flight": "DL452", "label": "Delta SFO→JFK", "route": "SFO-JFK" }], "note": "..." }
```

## GET /api/track/{flight}

Full flight data bundle: provider payloads + derived calculations + ETA.

### Path parameter

| Name | Type | Rules |
|---|---|---|
| `flight` | string | IATA flight number, e.g. `DL452`, `ua1234a`. Letters/digits only, 2–3 letter designator + 1–4 digits + optional letter suffix. Normalized to uppercase, spaces stripped. |

### Errors

| Status | Meaning |
|---|---|
| 400 | Invalid flight number format |
| 404 | Flight not found in any provider |
| 429 | Upstream rate limit (AirLabs free tier) |
| 500 | Server misconfiguration (missing `AIRLABS_API_KEY`) |

### Response 200 schema

```jsonc
{
  "success": true,
  "version": "1.0.0",
  "flight": "DL452",
  "generated_at": "ISO-8601 UTC",
  "elapsed_ms": 1234,
  "data": {
    "airlabs": { /* raw AirLabs flight object or null */ },
    "airplanes_live": {
      "aircraft": { /* raw ADS-B object or null */ },
      "endpoint_used": "icao|callsign|null",
      "source": "airplanes.live|adsb.lol|null",
      "msg": "...", "now": 1234567890
    },
    "weather": {
      "departure":  { "icao": "...", "metar": {...}, "taf": {...}, "available": true },
      "destination": { /* same shape */ }
    },
    "faa": {
      "airports": [ /* advisory entries: category, airport_code, direction, reason, avg_delay, max_delay, trend */ ],
      "update_time": "feed timestamp",
      "alerts_xml": "...",
      "fetched_at": "ISO-8601"
    },
    "airports": {
      "departure":  { "icao": "...", "iata": "...", "name": "...", "lat": 0, "lon": 0 },
      "destination": { /* same */ }
    }
  },
  "calculations": {
    "remaining_nm": 0, "progress_percent": 0,
    "distance_from_departure_nm": 0, "total_route_nm": 0,
    "headwind_kts": 0, "tailwind_kts": 0, "crosswind_kts": 0,
    "crab_angle_deg": 0, "flight_phase": "Cruising",
    "flight_phase_reason": "...",
    "position_age_s": 0, "position_stale": false,
    "speed_summary": { /* groundspeed/TAS/wind components */ }
  },
  "eta": {
    "wheels_down": "ISO-8601|null",
    "gate_arrival": "ISO-8601|null",
    "wheels_down_local": "...", "gate_arrival_local": "...",
    "base_minutes": 0, "approach_buffer": 8, "weather_buffer": 0, "taxi_buffer": 8,
    "total_minutes_to_wheels_down": 0, "total_minutes_to_gate": 0,
    "minutes_remaining_wheels_down": 0, "minutes_remaining_gate": 0,
    "reasons": ["..."], "unavailable_reason": null,
    "weather_detail": { "buffer_min": 0, "reasons": [], "severity": "none" },
    "sfo_note": null,
    "disclaimer": "Calculated estimate only — not an official airline arrival time.",
    "generated_at": "ISO-8601"
  },
  "providers": {
    "airlabs":        { "status": "success|partial|unavailable|rate_limited|error", "error?": "..." },
    "airplanes_live": { "status": "...", "endpoint?": "icao|callsign" },
    "weather":        { "status": "...", "departure": {...}, "destination": {...} },
    "faa":            { "status": "..." }
  }
}
```

### Provider degradation behavior

- Any subset of providers may fail; the response remains HTTP 200 as long as some data exists.
- `data.<provider>` is `null` when that provider failed.
- Calculated fields are `null` when inputs are missing; `eta.unavailable_reason` explains why.
- `providers.<name>.status` reflects the individual outcome.

### Example

```bash
curl "https://flight-mission-control.pages.dev/api/track/DL452"
curl "https://flight-mission-control.pages.dev/api/track/ua1234a"
curl "https://flight-mission-control.pages.dev/api/track/bad!flight"   # → 400
```
