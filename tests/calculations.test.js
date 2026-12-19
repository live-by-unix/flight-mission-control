import test from 'node:test';
import assert from 'node:assert/strict';
import {
  haversineNm, routeProgress, windComponents, speedSummary, crabAngle,
  detectFlightPhase, computeEta, weatherDelayBuffer, sfoCapacityNote,
  normalizeAngleDeg, angleDiffDeg, validLatLon, EARTH_RADIUS_NM,
} from '../src/calculations.js';

// NYC -> London approx great-circle ~ 3000 NM? Use known values.
test('haversine: identical coordinates -> 0', () => {
  assert.equal(haversineNm(40.6, -73.8, 40.6, -73.8), 0);
});

test('haversine: JFK->LHR ~ 3000 NM', () => {
  const d = haversineNm(40.6398, -73.7789, 51.47, -0.4543);
  assert.ok(d > 2900 && d < 3100, `got ${d}`);
});

test('haversine: trans-Pacific LAX->NRT ~ 4700 NM', () => {
  const d = haversineNm(33.9425, -118.4081, 35.7647, 140.3864);
  assert.ok(d > 4600 && d < 4800, `got ${d}`);
});

test('haversine: crosses date line correctly (Fiji->LA)', () => {
  // Two points near +/-180 should produce short distance, not ~20000 NM.
  const d = haversineNm(-17.8, 177.4, 37.6, -122.4); // Nadi -> SFO-ish
  assert.ok(d > 3500 && d < 5000, `got ${d}`);
});

test('haversine: invalid coords -> null', () => {
  assert.equal(haversineNm(91, 0, 0, 0), null);
  assert.equal(haversineNm('x', 0, 0, 0), null);
  assert.equal(haversineNm(null, null, null, null), null);
});

test('routeProgress: midpoint ~50%', () => {
  // JFK -> LHR midpoint roughly over Atlantic
  const dep = { lat: 40.6398, lon: -73.7789 };
  const arr = { lat: 51.47, lon: -0.4543 };
  // midpoint via slerp-ish: average lon with wrap is messy; use a simpler route: equator east
  const dep2 = { lat: 0, lon: 0 };
  const arr2 = { lat: 0, lon: 60 };
  const mid = { lat: 0, lon: 30 };
  const p = routeProgress(mid.lat, mid.lon, dep2.lat, dep2.lon, arr2.lat, arr2.lon);
  assert.ok(Math.abs(p.progress_percent - 50) < 2, `got ${p.progress_percent}`);
  assert.ok(p.remaining_nm > 0);
  assert.equal(p.is_straight_line_estimate, true);
});

test('routeProgress: invalid aircraft pos -> null', () => {
  assert.equal(routeProgress(null, null, 0, 0, 1, 1), null);
});

test('windComponents: headwind', () => {
  // Wind from north (360) at 20kt, heading north (360) -> 20kt headwind
  const r = windComponents({ windDirDeg: 360, windSpeedKt: 20, headingDeg: 360 });
  assert.equal(r.headwind_kts, 20);
  assert.equal(r.tailwind_kts, -20);
  assert.equal(r.crosswind_kts, 0);
});

test('windComponents: tailwind', () => {
  // Wind from south (180) at 20kt, heading north -> 20kt tailwind (headwind=-20)
  const r = windComponents({ windDirDeg: 180, windSpeedKt: 20, headingDeg: 360 });
  assert.equal(r.headwind_kts, -20);
  assert.equal(r.tailwind_kts, 20);
});

test('windComponents: pure crosswind from right', () => {
  // Wind from east (90), heading north (360/0) -> wind from right -> +crosswind
  const r = windComponents({ windDirDeg: 90, windSpeedKt: 30, headingDeg: 0 });
  assert.ok(r.crosswind_kts > 29 && r.crosswind_kts < 31, `got ${r.crosswind_kts}`);
  assert.equal(r.headwind_kts, 0);
});

test('windComponents: 45deg headwind+crosswind', () => {
  // Wind from NE (45), heading north -> headwind 20*cos45 ~14.1, crosswind 20*sin45 ~14.1
  const r = windComponents({ windDirDeg: 45, windSpeedKt: 20, headingDeg: 0 });
  assert.ok(Math.abs(r.headwind_kts - 14.1) < 0.2);
  assert.ok(Math.abs(r.crosswind_kts - 14.1) < 0.2);
});

test('crabAngle: 359/1 boundary', () => {
  assert.equal(normalizeAngleDeg(359 - 1), -2);
  assert.equal(crabAngle(1, 359), 2); // track 1, heading 359 -> +2
  assert.equal(crabAngle(359, 1), -2);
});

test('speedSummary: missing wind -> no wind fields', () => {
  const s = speedSummary({ gsKt: 450, tasKt: 440, trackDeg: 90, trueHeadingDeg: 90 });
  assert.equal(s.groundspeed_kts, 450);
  assert.equal(s.approx_along_track_wind_kts, 10);
  assert.equal(s.headwind_kts, undefined);
});

test('detectFlightPhase: climbing', () => {
  const p = detectFlightPhase({ altBaroFt: 30000, gsKt: 450, vsFpm: 1500 });
  assert.equal(p.phase, 'Climbing');
});

test('detectFlightPhase: cruising', () => {
  const p = detectFlightPhase({ altBaroFt: 35000, gsKt: 480, vsFpm: 0 });
  assert.equal(p.phase, 'Cruising');
});

test('detectFlightPhase: descending enroute', () => {
  const p = detectFlightPhase({ altBaroFt: 20000, gsKt: 400, vsFpm: -1000 });
  assert.equal(p.phase, 'Descending');
});

test('detectFlightPhase: approach near destination', () => {
  const p = detectFlightPhase({
    altBaroFt: 8000, gsKt: 250, vsFpm: -800,
    lat: 37.5, lon: -122.2, arrLat: 37.6213, arrLon: -122.379,
  });
  assert.equal(p.phase, 'Approach');
});

test('detectFlightPhase: on ground requires both low alt and low speed', () => {
  const p = detectFlightPhase({ altBaroFt: 50, gsKt: 10, vsFpm: 0 });
  assert.equal(p.phase, 'On Ground / Taxiing');
  // Missing speed -> not automatically ground
  const p2 = detectFlightPhase({ altBaroFt: 50, gsKt: null, vsFpm: null });
  assert.notEqual(p2.phase, 'On Ground / Taxiing');
});

test('detectFlightPhase: ADS-B "ground" altitude normalized to 0 -> On Ground', () => {
  // Route handler maps alt_baro:'ground' -> 0 before calling; verify result.
  const p = detectFlightPhase({ altBaroFt: 0, gsKt: 0.1, vsFpm: 0 });
  assert.equal(p.phase, 'On Ground / Taxiing');
});

test('detectFlightPhase: insufficient data -> Unknown', () => {
  const p = detectFlightPhase({});
  assert.equal(p.phase, 'Unknown');
});

test('computeEta: normal flight', () => {
  const eta = computeEta({
    remainingNm: 500, groundSpeedKt: 450, positionAgeS: 30,
    metar: null, destinationIcao: 'KJFK',
    now: new Date('2026-12-19T12:00:00Z'),
  });
  assert.equal(eta.base_minutes !== null, true);
  assert.ok(eta.wheels_down);
  assert.ok(eta.gate_arrival);
  // base ~66.7min + 8 approach + 8 taxi
  assert.ok(eta.total_minutes_to_gate > 75 && eta.total_minutes_to_gate < 90);
});

test('computeEta: zero groundspeed -> unavailable', () => {
  const eta = computeEta({ remainingNm: 100, groundSpeedKt: 0 });
  assert.equal(eta.wheels_down, null);
  assert.ok(eta.unavailable_reason);
});

test('computeEta: stale position -> unavailable', () => {
  const eta = computeEta({ remainingNm: 100, groundSpeedKt: 400, positionAgeS: 900 });
  assert.equal(eta.wheels_down, null);
});

test('computeEta: implausible groundspeed', () => {
  const eta = computeEta({ remainingNm: 100, groundSpeedKt: 900 });
  assert.equal(eta.wheels_down, null);
});

test('computeEta: already arrived', () => {
  const eta = computeEta({ remainingNm: 0, groundSpeedKt: 200 });
  assert.equal(eta.wheels_down, null);
});

// --- Weather delay model ---
const baseMetar = { wind_dir_deg: 270, wind_speed_kt: 10, visibility_statute_mi: 10, ceiling_ft: 5000, raw_weather: '' };

test('weatherDelayBuffer: clear weather -> 0', () => {
  const w = weatherDelayBuffer({ metar: baseMetar });
  assert.equal(w.buffer_min, 0);
  assert.equal(w.reasons.length, 0);
});

test('weatherDelayBuffer: rain', () => {
  const w = weatherDelayBuffer({ metar: { ...baseMetar, raw_weather: 'RA' } });
  assert.ok(w.buffer_min >= 12);
  assert.ok(w.reasons.some(r => /precipitation/i.test(r)));
});

test('weatherDelayBuffer: thunderstorm highest', () => {
  const w = weatherDelayBuffer({ metar: { ...baseMetar, raw_weather: 'TSRA', ceiling_ft: 800 } });
  assert.ok(w.buffer_min >= 16);
});

test('weatherDelayBuffer: fog + low vis', () => {
  const w = weatherDelayBuffer({ metar: { ...baseMetar, raw_weather: 'FG', visibility_statute_mi: 0.5 } });
  assert.ok(w.buffer_min >= 14);
});

test('weatherDelayBuffer: gusts >= 25kt', () => {
  const w = weatherDelayBuffer({ metar: { ...baseMetar, wind_gust_kt: 30 } });
  assert.ok(w.buffer_min >= 12);
});

test('weatherDelayBuffer: no duplicate stacking (TS implies precip once)', () => {
  const w = weatherDelayBuffer({ metar: { ...baseMetar, raw_weather: 'TSRA', visibility_statute_mi: 2 } });
  // Should not double-count TS and RA separately
  assert.ok(w.reasons.filter(r => /thunderstorm/i.test(r)).length === 1);
});

test('weatherDelayBuffer: missing metar -> 0 buffer with note', () => {
  const w = weatherDelayBuffer({ metar: null });
  assert.equal(w.buffer_min, 0);
});

test('sfoCapacityNote: KSFO adverse weather', () => {
  const note = sfoCapacityNote({ icao: 'KSFO', metar: { ...baseMetar, wind_gust_kt: 30, visibility_statute_mi: 2 }, weatherBuffer: { score: 5 } });
  assert.ok(note.note.includes('parallel'));
  assert.equal(note.is_capacity_reduction_confirmed, false);
});

test('sfoCapacityNote: non-SFO -> null', () => {
  assert.equal(sfoCapacityNote({ icao: 'KJFK', metar: baseMetar }), null);
});

test('validLatLon', () => {
  assert.equal(validLatLon(37.6, -122.3), true);
  assert.equal(validLatLon(91, 0), false);
});
