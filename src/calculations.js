// Aviation calculations engine — pure, deterministic, independently testable.
// All distances in nautical miles, speeds in knots, altitudes in feet,
// vertical rates in feet/minute unless noted otherwise.

export const EARTH_RADIUS_NM = 3440.065; // mean Earth radius in nautical miles
export const APPROACH_BUFFER_MIN = 8;
export const TAXI_IN_BUFFER_MIN = 8;
export const SECONDS_PER_NM_AT_1KT = 3600; // convenience constant

export function isFiniteNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

export function toNum(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

// --- Angular helpers -------------------------------------------------------

// Normalize an angle (degrees) into [-180, 180).
export function normalizeAngleDeg(angle) {
  let a = ((angle % 360) + 360) % 360;
  if (a >= 180) a -= 360;
  return a;
}

// Smallest signed difference target - current, handling the 359/1 boundary.
export function angleDiffDeg(current, target) {
  return normalizeAngleDeg(target - current);
}

// --- Great-circle / haversine ----------------------------------------------

function toRad(deg) { return (deg * Math.PI) / 180; }

// Distance between two lat/lon points in nautical miles.
export function haversineNm(lat1, lon1, lat2, lon2) {
  const la1 = toNum(lat1), lo1 = toNum(lon1), la2 = toNum(lat2), lo2 = toNum(lon2);
  if (la1 === null || lo1 === null || la2 === null || lo2 === null) return null;
  if (Math.abs(la1) > 90 || Math.abs(la2) > 90 || Math.abs(lo1) > 180 || Math.abs(lo2) > 180) return null;
  const dLat = toRad(la2 - la1);
  const dLon = toRad(lo2 - lo1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(la1)) * Math.cos(toRad(la2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_NM * c;
}

// Great-circle route progress. Returns straight-line geographic progress
// between endpoints — NOT actual flown distance along an airway.
// aircraft position -> distance traveled from departure (straight line),
// distance remaining to destination (straight line).
export function routeProgress(acLat, acLon, depLat, depLon, arrLat, arrLon) {
  const total = haversineNm(depLat, depLon, arrLat, arrLon);
  if (total === null || total === 0) return null;
  const distFromDep = haversineNm(depLat, depLon, acLat, acLon);
  const remaining = haversineNm(acLat, acLon, arrLat, arrLon);
  if (distFromDep === null || remaining === null) return null;
  // Remaining distance is the physically meaningful value for ETA purposes.
  // Percentage is clamped because aircraft rarely sit exactly on the
  // great-circle line and can exceed 100% near the destination.
  const progressPercent = clamp((distFromDep / total) * 100, 0, 100);
  const remainingPercent = clamp((remaining / total) * 100, 0, 100);
  return {
    total_nm: round2(total),
    distance_from_departure_nm: round2(distFromDep),
    remaining_nm: round2(remaining),
    progress_percent: round2(progressPercent),
    remaining_percent: round2(remainingPercent),
    // Sum of the two legs approximates total; the difference is off-track error.
    is_straight_line_estimate: true,
    note: 'Straight-line great-circle distances. Actual flown distance along airways may differ.',
  };
}

// --- Wind / aerodynamic vector math ----------------------------------------

// Heading/track convention: degrees clockwise from true north (0-360).
// Wind direction convention: direction wind blows FROM, degrees true.
//
// Returns headwind/tailwind (positive = headwind), crosswind (positive =
// wind from the right of the aircraft nose), crab angle, and components.
export function windComponents({ windDirDeg, windSpeedKt, headingDeg }) {
  const wd = toNum(windDirDeg), ws = toNum(windSpeedKt), hd = toNum(headingDeg);
  if (wd === null || ws === null || hd === null) {
    return { headwind_kts: null, tailwind_kts: null, crosswind_kts: null, crab_angle_deg: null, valid: false };
  }
  if (ws < 0) return { headwind_kts: null, tailwind_kts: null, crosswind_kts: null, crab_angle_deg: null, valid: false };

  // Angle between wind source direction and aircraft heading.
  // Positive delta => wind has a component from the right.
  const delta = angleDiffDeg(hd, wd); // wd - hd normalized
  const rad = toRad(delta);
  // Headwind = component of wind velocity opposing aircraft motion.
  // Wind blows toward (wd+180); component along heading:
  //   along = ws * cos(delta)  -> positive means wind pushing aircraft backward (headwind)
  const headwind = ws * Math.cos(rad);
  // Crosswind: positive = from the right.
  // Wind from direction wd, aircraft heading hd. If wd is 90deg right of hd,
  // crosswind is from the right => positive.
  const crosswind = ws * Math.sin(rad);
  // Crab angle: aircraft heading must point into the wind to hold track.
  // If wind is from the right (crosswind > 0), nose must be left of track => negative crab.
  const crab = -Math.asin(clamp(crosswind / (ws || 1), -1, 1)) * (180 / Math.PI);

  return {
    headwind_kts: round1(headwind),
    tailwind_kts: round1(-headwind),
    crosswind_kts: round1(crosswind),
    crab_angle_deg: ws === 0 ? 0 : round1(crab),
    wind_from_deg: round1(((wd % 360) + 360) % 360),
    wind_speed_kts: round1(ws),
    valid: true,
  };
}

// Groundspeed / speed relationships. GS and TAS come from ADS-B where
// available. The along-track difference (GS - TAS projected) is only an
// approximation of wind — document that honestly.
export function speedSummary({ gsKt, tasKt, iasKt, mach, trackDeg, trueHeadingDeg, magHeadingDeg, windDirDeg, windSpeedKt }) {
  const gs = toNum(gsKt), tas = toNum(tasKt);
  const out = {
    groundspeed_kts: gs,
    true_airspeed_kts: tas,
    indicated_airspeed_kts: toNum(iasKt),
    mach: toNum(mach),
    track_deg: toNum(trackDeg),
    true_heading_deg: toNum(trueHeadingDeg),
    magnetic_heading_deg: toNum(magHeadingDeg),
  };
  if (gs !== null && tas !== null) {
    // Approximate along-track wind component only.
    out.approx_along_track_wind_kts = round1(gs - tas);
    out.wind_note = 'GS-TAS is an approximation of the along-track wind component, not a direct wind measurement. Use vector math with reported wind for components.';
  }
  const headingForWind = toNum(trueHeadingDeg) ?? toNum(trackDeg);
  if (windDirDeg != null && windSpeedKt != null && headingForWind != null) {
    Object.assign(out, windComponents({ windDirDeg, windSpeedKt, headingDeg: headingForWind }));
  }
  return out;
}

// Crab angle between track (actual flight path) and heading (nose direction).
export function crabAngle(trackDeg, headingDeg) {
  const t = toNum(trackDeg), h = toNum(headingDeg);
  if (t === null || h === null) return null;
  return round1(normalizeAngleDeg(t - h));
}

// --- Flight phase detection -------------------------------------------------

// Documented thresholds:
//  - On ground: baro/geom altitude <= 100 ft AND groundspeed < 60 kt,
//    or ADS-B reports no airborne indicators.
//  - Climb: vertical rate >= +300 ft/min.
//  - Descent: vertical rate <= -300 ft/min.
//  - Approach: descending AND below 10,000 ft AND within ~60 NM of destination,
//    or below 5,000 ft descending on final.
//  - Cruise: otherwise airborne.
export const PHASE_THRESHOLDS = {
  ground_altitude_ft: 100,
  ground_speed_kt: 60,
  climb_vs_fpm: 300,
  descent_vs_fpm: -300,
  approach_altitude_ft: 10000,
  approach_range_nm: 60,
  final_altitude_ft: 5000,
};

export function detectFlightPhase({
  altBaroFt, altGeomFt, gsKt, vsFpm, lat, lon,
  depLat, depLon, arrLat, arrLon, squawk,
} = {}) {
  const alt = toNum(altBaroFt) ?? toNum(altGeomFt);
  const gs = toNum(gsKt);
  const vs = toNum(vsFpm);

  // Cannot determine without altitude and speed.
  if (alt === null && gs === null) return { phase: 'Unknown', reason: 'Insufficient telemetry (no altitude or speed)' };

  // Ground detection requires BOTH low altitude and low speed; a missing
  // speed does not imply ground, and vice versa.
  const lowAlt = alt !== null && alt <= PHASE_THRESHOLDS.ground_altitude_ft;
  const lowSpeed = gs === null ? null : gs < PHASE_THRESHOLDS.ground_speed_kt;
  // Require BOTH low altitude and low speed — a missing field never implies ground.
  if (lowAlt && lowSpeed === true) {
    return { phase: 'On Ground / Taxiing', reason: `Altitude ${Math.round(alt ?? -1)} ft, GS ${gs ?? 'N/A'} kt` };
  }
  if (alt === null || vs === null) {
    return { phase: 'Unknown', reason: 'Missing vertical rate or altitude for phase determination' };
  }

  const remaining = (arrLat != null && arrLon != null && lat != null && lon != null)
    ? haversineNm(lat, lon, arrLat, arrLon) : null;

  if (vs >= PHASE_THRESHOLDS.climb_vs_fpm) {
    return { phase: 'Climbing', reason: `Vertical rate +${Math.round(vs)} ft/min` };
  }
  if (vs <= PHASE_THRESHOLDS.descent_vs_fpm) {
    const onApproach =
      (alt < PHASE_THRESHOLDS.approach_altitude_ft && remaining !== null && remaining < PHASE_THRESHOLDS.approach_range_nm) ||
      alt < PHASE_THRESHOLDS.final_altitude_ft;
    if (onApproach) {
      return { phase: 'Approach', reason: `Descending ${Math.round(vs)} ft/min at ${Math.round(alt)} ft, ${remaining !== null ? Math.round(remaining) + ' NM to destination' : 'destination range unknown'}` };
    }
    return { phase: 'Descending', reason: `Vertical rate ${Math.round(vs)} ft/min` };
  }
  return { phase: 'Cruising', reason: `Vertical rate ${Math.round(vs)} ft/min, altitude ${Math.round(alt)} ft` };
}

// --- ETA engine --------------------------------------------------------------

export const ETA_CONFIG = {
  approach_buffer_min: APPROACH_BUFFER_MIN,
  taxi_in_buffer_min: TAXI_IN_BUFFER_MIN,
  min_groundspeed_kt: 80,      // below this, estimate is unreliable
  max_groundspeed_kt: 700,     // above this, implausible for typical ops
  max_position_age_s: 600,     // position older than this is stale for ETA
};

// Weather delay model — inspect decoded METAR fields.
// Returns buffer minutes + transparent reasons.
export function weatherDelayBuffer({ metar } = {}) {
  if (!metar || typeof metar !== 'object') {
    return { buffer_min: 0, reasons: [], applied: [], severity: 'none', note: 'No METAR available; no weather adjustment applied.' };
  }
  let score = 0;
  const reasons = [];
  const applied = [];

  const wx = (metar.raw_weather || metar.weather || '').toUpperCase();
  const vis = toNum(metar.visibility_statute_mi ?? metar.visib);
  const ceiling = toNum(metar.ceiling_ft ?? metar.cloud_base_ft);
  const gusts = toNum(metar.wind_gust_kt ?? metar.windGustKt);

  const hasThunder = /TS/.test(wx);
  const hasHeavyPrecip = /\+?(RA|DZ|SH|TS|FZ)/.test(wx);
  const hasLowVisWx = /(BR|FG|HZ|FU)/.test(wx);

  // Precipitation / reduced-visibility phenomena
  if (hasThunder) {
    score += 4; applied.push('thunderstorm');
    reasons.push('Thunderstorm activity reported (TS).');
  } else if (hasHeavyPrecip) {
    score += 2; applied.push('precipitation');
    reasons.push('Precipitation reported in METAR.');
  } else if (hasLowVisWx) {
    score += 2; applied.push('obscuration');
    reasons.push('Reduced-visibility obscuration (BR/FG/HZ) reported.');
  }

  // Visibility < 4 SM
  if (vis !== null && vis < 4) {
    score += vis < 1 ? 3 : 2;
    applied.push('low_visibility');
    reasons.push(`Visibility below 4 SM (${vis} SM reported).`);
  }

  // Ceiling < 1500 ft
  if (ceiling !== null && ceiling < 1500) {
    score += ceiling < 500 ? 4 : 3;
    applied.push('low_ceiling');
    reasons.push(`Ceiling below 1,500 ft (${Math.round(ceiling)} ft reported).`);
  }

  // Gusts >= 25 kt
  if (gusts !== null && gusts >= 25) {
    score += 2;
    applied.push('high_gusts');
    reasons.push(`Wind gusts at or above 25 knots (${Math.round(gusts)} kt reported).`);
  }

  // Map score to a 12-22 minute spacing buffer.
  let buffer = 0;
  if (score > 0) {
    buffer = clamp(12 + score * 2, 12, 22);
    buffer = Math.round(buffer);
  }

  return {
    buffer_min: buffer,
    reasons,
    applied,
    severity: score === 0 ? 'none' : score <= 2 ? 'minor' : score <= 5 ? 'moderate' : 'severe',
    score,
    note: buffer > 0 ? `Weather spacing adjustment: +${buffer} minutes` : 'No significant weather delays indicated by destination METAR.',
  };
}

// SFO-specific arrival capacity note.
export function sfoCapacityNote({ icao, metar, weatherBuffer }) {
  if (String(icao).toUpperCase() !== 'KSFO') return null;
  const wx = weatherBuffer || weatherDelayBuffer({ metar });
  const gusts = metar ? toNum(metar.wind_gust_kt ?? metar.windGustKt) : null;
  const vis = metar ? toNum(metar.visibility_statute_mi ?? metar.visib) : null;
  const adverse = (gusts !== null && gusts >= 25) || (vis !== null && vis < 4) || wx.score >= 3;
  return {
    airport: 'KSFO',
    parallel_runways: ['28L/28R', '1L/1R'],
    note: adverse
      ? 'Adverse weather/wind reported at KSFO. Closely spaced parallel runway operations (28L/28R, 1L/1R) may see reduced arrival capacity and increased spacing. This is an estimate — confirm with FAA NAS status for current runway configuration.'
      : 'KSFO parallel runway operations (28L/28R, 1L/1R) normally support high arrival capacity. No capacity reduction indicated by current METAR.',
    is_capacity_reduction_confirmed: false,
  };
}

// Full ETA calculation.
// inputs: remainingNm, groundSpeedKt, positionAgeS, metar, isSfo, taxiBufferMin
export function computeEta({ remainingNm, groundSpeedKt, positionAgeS, metar, destinationIcao, now = new Date() } = {}) {
  const result = {
    wheels_down: null, gate_arrival: null,
    base_minutes: null, approach_buffer: ETA_CONFIG.approach_buffer_min,
    weather_buffer: 0, taxi_buffer: ETA_CONFIG.taxi_in_buffer_min,
    reasons: [], unavailable_reason: null,
    generated_at: now.toISOString(),
  };

  const rem = toNum(remainingNm);
  const gs = toNum(groundSpeedKt);
  const age = toNum(positionAgeS);

  if (rem === null || rem <= 0) {
    result.unavailable_reason = 'Aircraft is at or past destination (no remaining distance).';
    return result;
  }
  if (gs === null) {
    result.unavailable_reason = 'Groundspeed unavailable.';
    return result;
  }
  if (gs < ETA_CONFIG.min_groundspeed_kt) {
    result.unavailable_reason = `Groundspeed ${Math.round(gs)} kt below minimum ${ETA_CONFIG.min_groundspeed_kt} kt — aircraft on ground, taxiing, or not yet airborne.`;
    return result;
  }
  if (gs > ETA_CONFIG.max_groundspeed_kt) {
    result.unavailable_reason = `Groundspeed ${Math.round(gs)} kt implausible (> ${ETA_CONFIG.max_groundspeed_kt} kt).`;
    return result;
  }
  if (age !== null && age > ETA_CONFIG.max_position_age_s) {
    result.unavailable_reason = `Position report is stale (${Math.round(age)}s old).`;
    return result;
  }

  const baseMinutes = (rem / gs) * 60;
  if (!Number.isFinite(baseMinutes) || baseMinutes < 0) {
    result.unavailable_reason = 'Could not compute base flight time.';
    return result;
  }

  const weather = weatherDelayBuffer({ metar });
  result.weather_buffer = weather.buffer_min;
  result.reasons.push(...weather.reasons);

  const totalToWheels = baseMinutes + ETA_CONFIG.approach_buffer_min + weather.buffer_min;
  const totalToGate = totalToWheels + ETA_CONFIG.taxi_in_buffer_min;

  const wheelsDown = new Date(now.getTime() + totalToWheels * 60000);
  const gateArrival = new Date(now.getTime() + totalToGate * 60000);

  result.base_minutes = round1(baseMinutes);
  result.total_minutes_to_wheels_down = round1(totalToWheels);
  result.total_minutes_to_gate = round1(totalToGate);
  result.wheels_down = wheelsDown.toISOString();
  result.gate_arrival = gateArrival.toISOString();
  result.wheels_down_local = wheelsDown.toLocaleString();
  result.gate_arrival_local = gateArrival.toLocaleString();
  result.minutes_remaining_wheels_down = Math.round(totalToWheels);
  result.minutes_remaining_gate = Math.round(totalToGate);
  result.weather_detail = weather;
  result.sfo_note = destinationIcao ? sfoCapacityNote({ icao: destinationIcao, metar, weatherBuffer: weather }) : null;
  result.disclaimer = 'Calculated estimate only — not an official airline arrival time.';
  return result;
}

// --- Misc --------------------------------------------------------------------

export function round1(n) { return n === null || n === undefined ? null : Math.round(n * 10) / 10; }
export function round2(n) { return n === null || n === undefined ? null : Math.round(n * 100) / 100; }

// Validate coordinates.
export function validLatLon(lat, lon) {
  const la = toNum(lat), lo = toNum(lon);
  return la !== null && lo !== null && Math.abs(la) <= 90 && Math.abs(lo) <= 180;
}
