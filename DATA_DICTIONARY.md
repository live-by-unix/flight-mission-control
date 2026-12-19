# Data Dictionary

Fields exposed by `GET /api/track/{flight}`. **Raw** = passthrough from provider; **Calc** = derived by `src/calculations.js`; **Parsed** = decoded by `src/weather.js`.

## AirLabs (`data.airlabs`)

| Field | Meaning | Type | Missing behavior |
|---|---|---|---|
| flight_iata / flight_icao | Flight identifiers | string | null |
| hex | ICAO 24-bit address (used for ADS-B lookup) | string | ADS-B falls back to callsign |
| aircraft_icao / reg_number | Aircraft type / registration | string | null |
| airline_name / airline_iata / airline_icao | Operating airline | string | null |
| dep_iata/icao, arr_iata/icao | Route airports | string | null |
| dep_terminal/gate, arr_terminal/gate | Gates/terminals | string | null |
| dep_time(_utc), dep_estimated(_utc) | Departure schedule/estimate | string/epoch | null |
| arr_time(_utc), arr_estimated(_utc) | Arrival schedule/estimate | string/epoch | null |
| status | e.g. en-route, landed, cancelled, diverted | string | null |
| delay | Reported delay (minutes) | number | null |
| dep_delayed / arr_delayed | Delay flags | bool | null |
| duration | Scheduled block time (min) | number | null |

## ADS-B telemetry (`data.airplanes_live.aircraft`)

Sourced primarily from api.adsb.lol v2; api.airplanes.live v2 (same schema) is used when `AIRPLANES_LIVE_API_KEY` is configured. All fields are raw ADS-B/Mode-S. Full object preserved, including fields not listed.

| Field | Meaning | Units | Missing behavior |
|---|---|---|---|
| lat, lon | WGS-84 position | deg | position-dependent calcs → null |
| hex | ICAO address | — | — |
| flight | Callsign | — | — |
| seen / seen_pos | Seconds since last message / position | s | `position_stale` null |
| alt_baro / alt_geom | Barometric / geometric altitude | ft | phase detection may → Unknown |
| gs / tas / ias | Ground / true / indicated airspeed | kt | ETA → unavailable if gs invalid |
| mach | Mach number | — | display only |
| track | Course over ground | deg true | heading fallback chain |
| true_heading / mag_heading | Nose direction | deg | crab → null |
| baro_rate / geom_rate | Vertical rate | ft/min | phase → Unknown if both missing |
| squawk | Transponder code | octal | display only |
| category | ADS-B emitter category | — | display only |
| roll | Roll angle | deg | display only |
| oat / tat | Outside / total air temp | °C | display only |
| wd / ws | Wind direction (from) / speed | deg / kt | wind components → null |
| nav_qnh / nav_altitude_mcp / nav_heading / nav_modes | Autopilot/FMS state | hPa / ft / deg / string | display only |
| nic / nac_p / rssi | GPS integrity / signal | — / — / dB | display only |

## AviationWeather.gov (`data.weather.departure|destination`)

`metar.decoded` / `taf.decoded` are the raw JSON array entries from the API; `metar.parsed` / `taf.parsed` are normalized objects.

| Field | Meaning | Source | Missing behavior |
|---|---|---|---|
| metar.raw / taf.raw | Raw report string | AWC | null |
| station | ICAO id | parsed | — |
| obs_time | Observation time (Z) | parsed | — |
| wind_dir_deg / wind_speed_kt / wind_gust_kt | Wind | parsed | null / 'VRB' |
| visibility_statute_mi / visibility_m | Visibility | parsed | null |
| weather_codes / weather / raw_weather | Present weather | parsed | [] / null |
| clouds[] | cover + base_ft | parsed | [] |
| ceiling_ft | First BKN/OVC/VV base | parsed | null |
| temp_c / dewpoint_c | Temperature | parsed | null |
| altimeter_inhg / altimeter_hpa | Altimeter | parsed | null |
| flight_category | VFR/MVFR/IFR/LIFR | calc from ceiling+vis | 'VFR' default |

## FAA NAS Status (`data.faa`)

| Field | Meaning |
|---|---|
| airports[] | Advisory entries matching dep/arr airports (ARPT codes are FAA location ids, typically IATA) |
| airports[].category | Advisory type: Ground Delay Programs, Airspace Flow Programs, General Arrival/Departure Delay Info, Airport Closures, Ground Stops |
| airports[].airport_code / direction / reason / avg_delay / max_delay / trend | Parsed advisory fields |
| airports[].raw_excerpt | Bounded raw XML for the advisory |
| update_time | Feed timestamp from `<Update_Time>` |
| alerts_xml | Raw alerts feed excerpt (bounded 20KB) |

## Derived / calculated (`calculations`, `eta`)

| Field | Meaning | Notes |
|---|---|---|
| remaining_nm | Straight-line distance aircraft→destination | great-circle, **not** airway distance |
| distance_from_departure_nm | Straight-line departure→aircraft | same caveat |
| total_route_nm | Great-circle dep→arr | — |
| progress_percent | Clamped 0–100 | straight-line estimate |
| headwind_kts / tailwind_kts / crosswind_kts | Wind components vs heading | vector math; crosswind + = from right |
| approx_along_track_wind_kts | GS − TAS | **approximation only** |
| crab_angle_deg | normalize(track − heading) | handles 359°/1° |
| flight_phase | Climbing/Cruising/Descending/Approach/On Ground/Unknown | documented thresholds |
| position_age_s / position_stale | ADS-B freshness | stale >120s flagged in UI |
| eta.base_minutes | remainingNM/GS×60 | null if GS invalid |
| eta.approach_buffer | +8 min constant | configurable |
| eta.weather_buffer | 0–22 min from destination METAR | reasons[] explains each |
| eta.taxi_buffer | +8 min | configurable |
| eta.wheels_down / gate_arrival | ISO-8601 UTC estimates | **calculated, not official** |
| eta.sfo_note | KSFO parallel-runway capacity context | never claims confirmed config change |

## Unsupported / unavailable fields

- **Actual flown route distance** — not derivable from two points; reported as straight-line only.
- **ATC clearance / flow-control programs** — not exposed by chosen providers.
- **Historical telemetry** — in-memory only, resets on reload; never back-filled.
- **Gate assignment certainty** — only shown when AirLabs supplies `arr_gate`.
- **Squawk interpretation** — displayed raw; never asserted as emergency proof.
