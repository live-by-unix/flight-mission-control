import { normalizeFlightNumber } from '../../../src/validation.js';
import { resolveAirport } from '../../../src/aviation.js';
import {
  haversineNm, routeProgress, detectFlightPhase, speedSummary, crabAngle,
  computeEta, validLatLon, toNum,
} from '../../../src/calculations.js';
import { fetchAirlabs, fetchAirplanesLive, fetchAviationWeather, fetchFaaNasStatus } from '../../_lib/airlabs.js';

export const VERSION = '1.0.0';

function providerStatus(ok, extra = {}) {
  return ok ? { status: 'success', ...extra } : { status: 'unavailable', ...extra };
}

function settleResult(promise, provider) {
  return promise.then(
    v => ({ ok: true, value: v }),
    e => ({ ok: false, error: { provider, status: e.status || 'error', message: e.message } })
  );
}

export async function onRequestGet(context) {
  const { params, env } = context;
  const rawFlight = params.flight;

  // Validate
  const norm = normalizeFlightNumber(rawFlight);
  if (!norm.ok) {
    return json({ success: false, error: norm.error }, 400);
  }
  const flight = norm.value;

  const apiKey = env.AIRLABS_API_KEY;
  if (!apiKey) {
    return json({ success: false, error: 'Server configuration error: AIRLABS_API_KEY not configured.' }, 500);
  }

  const started = Date.now();

  // Kick off AirLabs first (need hex/icao for ADS-B lookup), then fan out.
  const airlabsResult = await settleResult(fetchAirlabs(flight, apiKey), 'airlabs');
  const airlabs = airlabsResult.ok ? airlabsResult.value : null;

  const hex = airlabs?.hex || null;
  const icaoCallsign = airlabs?.flight_icao || null;
  const depIcao = airlabs?.dep_icao || null;
  const arrIcao = airlabs?.arr_icao || null;

  // Parallel fan-out for the remaining providers.
  const [adsbResult, depWxResult, arrWxResult, faaResult] = await Promise.all([
    settleResult(fetchAirplanesLive(hex, icaoCallsign, env.AIRPLANES_LIVE_API_KEY || null), 'airplanes_live'),
    settleResult(fetchAviationWeather(depIcao), 'weather_dep'),
    settleResult(fetchAviationWeather(arrIcao), 'weather_arr'),
    settleResult(fetchFaaNasStatus([depIcao, arrIcao].filter(Boolean)), 'faa'),
  ]);

  const adsb = adsbResult.ok ? adsbResult.value : null;
  const aircraft = adsb?.aircraft || null;
  const depWx = depWxResult.ok ? depWxResult.value : null;
  const arrWx = arrWxResult.ok ? arrWxResult.value : null;
  const faa = faaResult.ok ? faaResult.value : null;

  // --- Airport coordinates ---
  const depAirport = resolveAirport(depIcao) || resolveAirport(airlabs?.dep_iata);
  const arrAirport = resolveAirport(arrIcao) || resolveAirport(airlabs?.arr_iata);

  // --- Position ---
  const acLat = toNum(aircraft?.lat);
  const acLon = toNum(aircraft?.lon);
  const hasPosition = validLatLon(acLat, acLon);

  // --- Calculations ---
  let calc = {
    remaining_nm: null, progress_percent: null, distance_from_departure_nm: null,
    total_route_nm: null, headwind_kts: null, tailwind_kts: null, crosswind_kts: null,
    crab_angle_deg: null, flight_phase: 'Unknown', flight_phase_reason: null,
    position_stale: null, position_age_s: null,
  };

  const arrMetar = arrWx?.metar?.parsed || null;
  const windDir = arrMetar?.wind_dir_deg && arrMetar.wind_dir_deg !== 'VRB' ? toNum(arrMetar.wind_dir_deg) : null;
  const windSpd = toNum(arrMetar?.wind_speed_kt ?? arrMetar?.wind_speed_mps);

  if (hasPosition && depAirport && arrAirport) {
    const prog = routeProgress(acLat, acLon, depAirport.lat, depAirport.lon, arrAirport.lat, arrAirport.lon);
    if (prog) {
      calc.remaining_nm = prog.remaining_nm;
      calc.progress_percent = prog.progress_percent;
      calc.distance_from_departure_nm = prog.distance_from_departure_nm;
      calc.total_route_nm = prog.total_nm;
      calc.progress_note = prog.note;
    }
  }

  const gsKt = toNum(aircraft?.gs);
  const tasKt = toNum(aircraft?.tas);
  const vsFpm = toNum(aircraft?.baro_rate);
  const trackDeg = toNum(aircraft?.track);
  const headingDeg = toNum(aircraft?.true_heading ?? aircraft?.heading);

  // Position age from airplanes.live 'seen' (seconds since last position) or 'seen_pos'
  const seenPos = toNum(aircraft?.seen_pos ?? aircraft?.seen);
  calc.position_age_s = seenPos;
  calc.position_stale = seenPos !== null ? seenPos > 120 : null;

  const speedInfo = speedSummary({
    gsKt, tasKt, iasKt: aircraft?.ias, mach: aircraft?.mach,
    trackDeg, trueHeadingDeg: headingDeg, magHeadingDeg: aircraft?.mag_heading,
    windDirDeg: windDir, windSpeedKt: windSpd,
  });
  calc.headwind_kts = speedInfo.headwind_kts ?? null;
  calc.tailwind_kts = speedInfo.tailwind_kts ?? null;
  calc.crosswind_kts = speedInfo.crosswind_kts ?? null;
  calc.crab_angle_deg = speedInfo.crab_angle_deg ?? crabAngle(trackDeg, headingDeg);
  calc.speed_summary = speedInfo;

  // ADS-B providers report alt_baro as the string "ground" for aircraft on
  // the surface — normalize to 0 ft so phase/ground detection works.
  const altBaroRaw = aircraft?.alt_baro;
  const altBaroFt = altBaroRaw === 'ground' ? 0 : toNum(altBaroRaw);
  const phase = detectFlightPhase({
    altBaroFt, altGeomFt: aircraft?.alt_geom === 'ground' ? 0 : toNum(aircraft?.alt_geom),
    gsKt, vsFpm, lat: acLat, lon: acLon,
    depLat: depAirport?.lat, depLon: depAirport?.lon,
    arrLat: arrAirport?.lat, arrLon: arrAirport?.lon,
    squawk: aircraft?.squawk,
  });
  calc.flight_phase = phase.phase;
  calc.flight_phase_reason = phase.reason;

  // --- ETA ---
  const eta = computeEta({
    remainingNm: calc.remaining_nm,
    groundSpeedKt: gsKt,
    positionAgeS: calc.position_age_s,
    metar: arrMetar,
    destinationIcao: arrIcao,
  });

  // --- Provider statuses ---
  const providers = {
    airlabs: airlabsResult.ok
      ? { status: 'success', fetched_at: new Date().toISOString() }
      : { status: airlabsResult.error.status === 'unavailable' ? 'unavailable' : 'error', error: airlabsResult.error.message },
    airplanes_live: adsbResult.ok
      ? { status: 'success', endpoint: adsb?.endpoint_used, source: adsb?.source, fetched_at: new Date().toISOString() }
      : { status: adsbResult.error.status === 'unavailable' ? 'unavailable' : 'error', error: adsbResult.error.message },
    weather: {
      status: (depWx || arrWx) ? 'success' : 'unavailable',
      departure: depWx ? { status: depWx.available ? 'success' : 'unavailable' } : { status: 'error' },
      destination: arrWx ? { status: arrWx.available ? 'success' : 'unavailable' } : { status: 'error' },
    },
    faa: faaResult.ok
      ? { status: 'success', fetched_at: faa?.fetched_at }
      : { status: faaResult.error.status === 'unavailable' ? 'unavailable' : 'error', error: faaResult.error.message },
  };

  // If AirLabs found nothing, flight is likely invalid/nonexistent -> 404
  const anyData = airlabs || aircraft || depWx?.available || arrWx?.available || faa?.airports?.length;
  const httpStatus = !airlabsResult.ok && !anyData ? 404 : 200;

  const response = {
    success: httpStatus === 200,
    version: VERSION,
    flight,
    generated_at: new Date().toISOString(),
    elapsed_ms: Date.now() - started,
    data: {
      airlabs,
      airplanes_live: adsb ? { aircraft, endpoint_used: adsb.endpoint_used, source: adsb.source, msg: adsb.msg, now: adsb.now } : null,
      weather: { departure: depWx, destination: arrWx },
      faa,
      airports: { departure: depAirport, destination: arrAirport },
    },
    calculations: calc,
    eta,
    providers,
  };

  return json(response, httpStatus, {
    'Cache-Control': 'no-store, no-cache, must-revalidate',
  });
}

function json(obj, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      ...extraHeaders,
    },
  });
}
