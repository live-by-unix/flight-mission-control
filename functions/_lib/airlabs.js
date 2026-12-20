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
// Primary: api.adsb.lol v2 (free, no key, same schema as airplanes.live).
// airplanes.live v2 requires an API key as of 2026 — used only when
// AIRPLANES_LIVE_API_KEY is configured. Both preserve the raw `ac` object.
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
    { base: 'https://api.adsb.lol', key: null, name: 'adsb.lol' },
    // airplanes.live requires a key; only try it when one is configured.
    ...(apiKey ? [{ base: 'https://api.airplanes.live', key: apiKey, name: 'airplanes.live' }] : []),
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

  // Merge AWC decoded JSON fields into the parsed METAR — the decoded values
  // are numeric/authoritative and more reliable than regex parsing.
  const metarParsed = parseMetar(metarRaw);
  const dec = metarArr[0];
  if (metarParsed && dec && typeof dec === 'object') {
    const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
    if (metarParsed.wind_dir_deg == null || metarParsed.wind_dir_deg === 'VRB') {
      const wdir = dec.wdir;
      metarParsed.wind_dir_deg = wdir === 'VRB' || wdir == null ? (wdir ?? metarParsed.wind_dir_deg) : num(wdir);
    }
    if (metarParsed.wind_speed_kt == null && dec.wspd != null) metarParsed.wind_speed_kt = num(dec.wspd);
    if (metarParsed.wind_gust_kt == null && dec.wgst != null) metarParsed.wind_gust_kt = num(dec.wgst);
    if (metarParsed.visibility_statute_mi == null && dec.visib != null) {
      const v = parseFloat(String(dec.visib));
      if (Number.isFinite(v)) metarParsed.visibility_statute_mi = v;
    }
    if (metarParsed.ceiling_ft == null && dec.ceil != null) metarParsed.ceiling_ft = num(dec.ceil);
    if (dec.fltCat) metarParsed.flight_category = String(dec.fltCat).toUpperCase();
    if (metarParsed.temp_c == null && dec.temp != null) metarParsed.temp_c = num(dec.temp);
    if (metarParsed.dewpoint_c == null && dec.dewp != null) metarParsed.dewpoint_c = num(dec.dewp);
    metarParsed.decoded_fields = {
      wdir: dec.wdir ?? null, wspd: dec.wspd ?? null, wgst: dec.wgst ?? null,
      visib: dec.visib ?? null, ceil: dec.ceil ?? null, fltCat: dec.fltCat ?? null,
    };
  }

  return {
    icao,
    metar: {
      raw: metarRaw,
      parsed: metarParsed,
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
// Real schema: <AIRPORT_STATUS_INFORMATION> with <Delay_type> sections:
//   Ground_Delay_List, Airspace_Flow_List, Arrival_Departure_Delay_List,
//   Airport_Closure_List, Ground_Stop_List (when present).
// <ARPT> codes are FAA location ids (typically IATA for US majors).
function arptVariants(icao) {
  if (!icao) return new Set();
  const c = icao.toUpperCase();
  const v = new Set([c]);
  // US/Canada: KJFK -> JFK ; Canadian CYVR -> YVR
  if (/^[KC]/.test(c)) v.add(c.slice(1));
  return v;
}

export async function fetchFaaNasStatus(icaoCodes = []) {
  const wanted = new Set();
  for (const c of icaoCodes.filter(Boolean)) for (const v of arptVariants(c)) wanted.add(v);

  const xml = await fetchText('https://nasstatus.faa.gov/api/airport-status-information?format=xml', { provider: 'faa' });
  const advisories = [];

  // Split into Delay_type blocks: <Delay_type><Name>X</Name> ... </Delay_type>
  const typeBlocks = xml.match(/<Delay_type>[\s\S]*?<\/Delay_type>/g) || [];
  for (const block of typeBlocks) {
    const name = (block.match(/<Name>([^<]+)<\/Name>/) || [])[1] || 'Unknown';
    // Each advisory item contains an <ARPT>code</ARPT>
    const items = block.split(/<Ground_Delay>|<Airspace_Flow>|<Delay>|<Airport>/).slice(1);
    for (const item of items) {
      const arpt = (item.match(/<ARPT>\s*([A-Za-z0-9]+)\s*<\/ARPT>/) || [])[1];
      if (!arpt) continue;
      const arptU = arpt.toUpperCase();
      // Match if the ARPT code corresponds to one of our airports
      // (wanted holds ICAO + IATA variants).
      const matches = wanted.size === 0 || [...wanted].some(w => arptU === w || arptU === w.slice(-3) || w.endsWith(arptU));
      if (!matches) continue;
      const fields = Object.fromEntries(
        [...item.matchAll(/<([A-Za-z_]+)[^>]*>([\s\S]*?)<\/\1>/g)]
          .filter(m => m[1] !== 'ARPT')
          .map(m => [m[1], m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()])
      );
      const depType = (item.match(/<Arrival_Departure[^>]*Type="([^"]+)"/) || [])[1] || null;
      const minD = (item.match(/<Min>([\s\S]*?)<\/Min>/) || [])[1]?.trim() || null;
      const maxD = (item.match(/<Max>([\s\S]*?)<\/Max>/) || [])[1]?.trim() || null;
      const trend = (item.match(/<Trend>([\s\S]*?)<\/Trend>/) || [])[1]?.trim() || null;
      advisories.push({
        category: name,
        airport_code: arptU,
        direction: depType,
        reason: fields.Reason || null,
        avg_delay: minD || fields.Avg || null,
        max_delay: maxD || fields.Max || null,
        trend,
        details: fields,
        raw_excerpt: item.slice(0, 1200),
      });
    }
  }

  // Also grab alerts feed (may be unavailable)
  let alerts = null;
  try {
    const alertXml = await fetchText('https://nasstatus.faa.gov/api/alerts?format=xml', { provider: 'faa' });
    alerts = alertXml.slice(0, 20000);
  } catch { /* alerts optional */ }

  return {
    airports: advisories,
    alerts_xml: alerts,
    fetched_at: new Date().toISOString(),
    update_time: (xml.match(/<Update_Time>([^<]+)<\/Update_Time>/) || [])[1] || null,
  };
}
