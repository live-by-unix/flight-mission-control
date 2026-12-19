import { fetchJson, fetchText, ProviderError } from '../_lib/providers.js';
import { parseMetar, parseTaf } from '../../src/weather.js';

const UA = { 'User-Agent': 'AviationMissionControl/1.0 (flight-tracker; contact: admin@flight-mission-control.pages.dev)' };

// AirLabs echoes the api_key back inside response.request.key — strip it.
function sanitizeAirlabs(data) {
  if (!data || typeof data !== 'object') return data;
  const clone = JSON.parse(JSON.stringify(data));
  const scrub = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    for (const k of Object.keys(obj)) {
      if (/api_key|apikey|api-key|secret|token|password/i.test(k)) delete obj[k];
      else scrub(obj[k]);
    }
  };
  scrub(clone);
  return clone;
}

// --- Source A: AirLabs ------------------------------------------------------
export async function fetchAirlabs(flight, apiKey) {
  const url = `https://airlabs.co/api/v9/flight?flight_iata=${encodeURIComponent(flight)}&api_key=${encodeURIComponent(apiKey)}`;
  const { data } = await fetchJson(url, { provider: 'airlabs', headers: UA });
  if (!data || data.error || (data.response && data.response.error)) {
    const errMsg = data?.error?.message || data?.response?.error?.message || 'AirLabs error';
    throw new ProviderError('airlabs', errMsg, { status: 'error' });
  }
  // v9 flight endpoint returns `response` as a single flight object
  // (or null when not found). Older docs show {flights:[...]} — handle both.
  let flightObj = null;
  if (data.response && typeof data.response === 'object') {
    if (Array.isArray(data.response.flights)) flightObj = data.response.flights[0] || null;
    else if (data.response.flight_iata || data.response.flight_icao || data.response.status) flightObj = data.response;
  }
  if (!flightObj) {
    throw new ProviderError('airlabs', 'No flight found', { status: 'unavailable' });
  }
  return sanitizeAirlabs(flightObj);
}

// --- Source B: ADS-B telemetry ----------------------------------------------
// Primary: airplanes.live v2 (requires API key as of 2026 — optional env).
// Fallback: api.adsb.lol v2 (same schema, no key). Both preserve raw `ac` object.
async function queryAdsbV2(baseUrl, path, apiKey) {
  const headers = { ...UA };
  if (apiKey) headers['X-API-Key'] = apiKey;
  const r = await fetchJson(`${baseUrl}${path}`, { provider: 'airplanes_live', headers });
  return r.data;
}

function pickAircraft(data) {
  const ac = Array.isArray(data?.ac) && data.ac.length ? data.ac[0] : data?.ac;
  return ac && typeof ac === 'object' ? ac : null;
}

export async function fetchAirplanesLive(hex, icaoCallsign, apiKey = null) {
  const attempts = [];
  // Build lookup paths: hex first, then callsign
  const paths = [];
  if (hex) paths.push({ path: `/v2/icao/${encodeURIComponent(hex)}`, kind: 'icao' });
  if (icaoCallsign) paths.push({ path: `/v2/callsign/${encodeURIComponent(icaoCallsign)}`, kind: 'callsign' });

  const sources = [
    { base: 'https://api.airplanes.live', key: apiKey, name: 'airplanes.live' },
    { base: 'https://api.adsb.lol', key: null, name: 'adsb.lol' },
  ];

  for (const src of sources) {
    for (const p of paths) {
      try {
        const data = await queryAdsbV2(src.base, p.path, src.key);
        const ac = pickAircraft(data);
        if (ac) {
          return { aircraft: ac, endpoint_used: p.kind, source: src.name, msg: data.msg, now: data.now };
        }
        attempts.push(`${src.name}${p.path}: empty`);
      } catch (e) {
        attempts.push(`${src.name}${p.path}: ${e.message}`);
      }
    }
  }
  throw new ProviderError('airplanes_live', `No ADS-B data (${attempts.slice(0, 2).join('; ')})`, { status: 'unavailable' });
}

// --- Source C: AviationWeather.gov -------------------------------------------
export async function fetchAviationWeather(icao) {
  if (!icao) return null;
  const id = encodeURIComponent(icao);
  const [metar, taf] = await Promise.all([
    fetchJson(`https://aviationweather.gov/api/data/metar?ids=${id}&format=json`, { provider: 'weather', headers: UA }).catch(e => ({ error: e })),
    fetchJson(`https://aviationweather.gov/api/data/taf?ids=${id}&format=json`, { provider: 'weather', headers: UA }).catch(e => ({ error: e })),
  ]);
  const metarArr = Array.isArray(metar.data) ? metar.data : [];
  const tafArr = Array.isArray(taf.data) ? taf.data : [];
  const metarRaw = metarArr[0]?.rawOb || metarArr[0]?.raw || null;
  const tafRaw = tafArr[0]?.rawTAF || tafArr[0]?.raw || null;
  return {
    icao,
    metar: {
      raw: metarRaw,
      parsed: parseMetar(metarRaw),
      decoded: metarArr[0] || null,
    },
    taf: {
      raw: tafRaw,
      parsed: parseTaf(tafRaw),
      decoded: tafArr[0] || null,
    },
    available: metarArr.length > 0 || tafArr.length > 0,
    errors: [metar.error, taf.error].filter(Boolean).map(e => e.message),
  };
}

// --- Source D: FAA NAS Status -------------------------------------------------
// https://nasstatus.faa.gov/api/airport-status-information?format=xml
export async function fetchFaaNasStatus(icaoCodes = []) {
  const wanted = new Set(icaoCodes.filter(Boolean).map(c => c.toUpperCase()));
  const xml = await fetchText('https://nasstatus.faa.gov/api/airport-status-information?format=xml', { provider: 'faa' });
  // Parse <AirportStatus> blocks
  const blocks = xml.match(/<AirportStatus>[\s\S]*?<\/AirportStatus>/g) || [];
  const results = [];
  for (const b of blocks) {
    const icao = (b.match(/<ARPT>\s*([A-Z0-9]+)\s*<\/ARPT>/i) || [])[1];
    if (!icao || (wanted.size && !wanted.has(icao.toUpperCase()))) continue;
    const get = (tag) => (b.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i')) || [])[1]?.trim() || null;
    results.push({
      airport_icao: icao,
      airport_iata: get('AP_NAME') || get('AP_NAME'),
      ground_stop: get('GND_STOP') === 'YES' || /ground.?stop/i.test(get('ARPT') || ''),
      ground_delay: get('DELAY_GROUND') || get('GND_DELAY') || null,
      arrival_delay: get('DELAY_ARRIVAL') || get('DELAY_ARR') || null,
      departure_delay: get('DELAY_DEPARTURE') || get('DELAY_DEP') || null,
      closure: get('CLOSURE') || null,
      raw_fields: Object.fromEntries(
        [...b.matchAll(/<([A-Z_]+)>([\s\S]*?)<\/\1>/g)].map(m => [m[1], m[2].trim()])
      ),
      source_xml_excerpt: b.slice(0, 2000),
    });
  }
  // Also grab alerts feed
  let alerts = null;
  try {
    const alertXml = await fetchText('https://nasstatus.faa.gov/api/alerts?format=xml', { provider: 'faa' });
    alerts = alertXml.slice(0, 20000); // keep bounded
  } catch { /* alerts optional */ }
  return { airports: results, alerts_xml: alerts, fetched_at: new Date().toISOString() };
}
