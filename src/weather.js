// METAR/TAF parsing helpers — decode common aviation weather codes.
// Does not depend on any upstream provider; operates on raw report strings
// and/or structured fields returned by AviationWeather.gov.

const WX_MAP = {
  RA: 'Rain', DZ: 'Drizzle', SN: 'Snow', SG: 'Snow grains',
  TS: 'Thunderstorm', GR: 'Hail', GS: 'Small hail', SH: 'Showers',
  BR: 'Mist', FG: 'Fog', FU: 'Smoke', HZ: 'Haze',
  DU: 'Dust', SA: 'Sand', PO: 'Dust/sand whirls',
  SQ: 'Squall', FC: 'Funnel cloud', SS: 'Sandstorm', DS: 'Duststorm',
  VA: 'Volcanic ash', UP: 'Unknown precipitation',
  IC: 'Ice crystals', PY: 'Ice pellets', PL: 'Ice pellets',
  FZ: 'Freezing', MI: 'Shallow', BC: 'Patches', DR: 'Drifting',
  BL: 'Blowing', PR: 'Partial', VCTS: 'Thunderstorm in vicinity',
};

const FLIGHT_CATEGORIES = [
  { maxCeiling: 500, maxVis: 1, cat: 'LIFR' },
  { maxCeiling: 1000, maxVis: 3, cat: 'IFR' },
  { maxCeiling: 3000, maxVis: 5, cat: 'MVFR' },
];

export function decodeWxCode(code) {
  if (!code) return null;
  const c = String(code).toUpperCase();
  if (WX_MAP[c]) return WX_MAP[c];
  // Handle intensity prefixes: -RA, +TSRA, VCSH etc.
  const stripped = c.replace(/^[-+]/, '').replace(/^VC/, '');
  return WX_MAP[stripped] || WX_MAP[stripped.slice(0, 2)] || null;
}

export function decodeFlightCategory({ ceilingFt, visibilitySm } = {}) {
  const ceil = ceilingFt != null ? Number(ceilingFt) : null;
  const vis = visibilitySm != null ? Number(visibilitySm) : null;
  if (ceil === null && vis === null) return 'VFR';
  // Category is the most restrictive applicable.
  const cats = [];
  if (ceil !== null || vis !== null) {
    if ((ceil !== null && ceil <= 500) || (vis !== null && vis <= 1)) cats.push('LIFR');
    else if ((ceil !== null && ceil <= 1000) || (vis !== null && vis <= 3)) cats.push('IFR');
    else if ((ceil !== null && ceil <= 3000) || (vis !== null && vis <= 5)) cats.push('MVFR');
  }
  return cats.length ? cats[0] : 'VFR';
}

// Minimal METAR parser for the fields the app needs.
// Example: "KSFO 191856Z 28015G25KT 10SM FEW250 17/12 A3001 RMK AO2"
// This is intentionally conservative — AviationWeather.gov also returns
// structured JSON which the backend prefers when available.
export function parseMetar(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const out = { raw: raw.trim() };
  const tokens = out.raw.split(/\s+/);

  // Station + time
  const station = tokens.find(t => /^[A-Z]{4}$/.test(t));
  const timeIdx = tokens.findIndex(t => /^[0-9]{6}Z$/.test(t));
  if (station) out.station = station;
  if (timeIdx >= 0) {
    const t = tokens[timeIdx];
    out.obs_time = `day${t.slice(0, 2)} ${t.slice(2, 4)}:${t.slice(4, 6)}Z`;
  }

  // Wind: dddffGfmKT or dddffKT or VRBffKT or dddffMPS
  for (let i = timeIdx >= 0 ? timeIdx + 1 : 1; i < tokens.length; i++) {
    const m = tokens[i].match(/^(\d{3}|VRB)(\d{2,3})(G(\d{2,3}))?(KT|MPS|KMH)/);
    if (m) {
      out.wind_dir_deg = m[1] === 'VRB' ? 'VRB' : parseInt(m[1], 10);
      out.wind_speed_kt = m[2].endsWith('MPS') || m[5] === 'MPS' ? null : parseInt(m[2], 10);
      if (m[5] === 'MPS') out.wind_speed_mps = parseFloat(m[2]) * 1.94384;
      if (m[4]) out.wind_gust_kt = parseInt(m[4], 10);
      out.wind_raw = tokens[i];
      break;
    }
    if (i > timeIdx + 6) break;
  }

  // Visibility: 10SM, 1 1/2SM, 9999, 8000, or leading digits+unit
  for (const t of tokens.slice(timeIdx >= 0 ? timeIdx + 1 : 1)) {
    const sm = t.match(/^(\d+)?\s?(\d)\/?(\d)?SM$/);
    const m = t.match(/^([0-9]{4})(NDV)?$/) || t.match(/^([0-9]+)SM$/);
    if (/SM$/.test(t) || /^[0-9]{4}$/.test(t)) {
      if (/SM$/.test(t)) {
        // crude: "10SM" -> 10, "1/2SM" -> 0.5
        const num = t.replace('SM', '');
        out.visibility_statute_mi = num.includes('/')
          ? (() => { const [a, b] = num.split('/').map(Number); return b ? a / b : parseFloat(a); })()
          : parseFloat(num);
      } else {
        out.visibility_m = parseInt(m[1], 10);
        out.visibility_statute_mi = Math.round((parseInt(m[1], 10) / 1609.34) * 100) / 100;
      }
      break;
    }
  }

  // Weather phenomena tokens
  const wxTokens = [];
  for (const t of tokens) {
    if (/^(-|\+|VC)?(TS|SH|FZ|MI|BC|DR|BL|PR)?(RA|DZ|SN|SG|IC|PL|GR|GS|UP|BR|FG|FU|HZ|DU|SA|PO|SQ|FC|SS|DS|VA)(RA|DZ|SN|TS|SH)?$/.test(t)) {
      wxTokens.push(t);
    }
  }
  if (wxTokens.length) {
    out.weather_codes = wxTokens;
    out.weather = wxTokens.map(decodeWxCode).filter(Boolean).join(', ');
    out.raw_weather = wxTokens.join(' ');
  }

  // Clouds: FEW/SCT/BKN/OVC/VV + height
  out.clouds = [];
  for (let i = 0; i < tokens.length; i++) {
    const m = tokens[i].match(/^(FEW|SCT|BKN|OVC|VV)(\d{3})/);
    if (m) {
      const layer = { cover: m[1], base_ft: parseInt(m[2], 10) * 100 };
      out.clouds.push(layer);
      if (!out.ceiling_ft && (m[1] === 'BKN' || m[1] === 'OVC' || m[1] === 'VV')) {
        out.ceiling_ft = layer.base_ft;
      }
    }
    if (tokens[i] === 'SKC' || tokens[i] === 'CLR' || tokens[i] === 'NSC' || tokens[i] === 'NCD') {
      out.clouds.push({ cover: tokens[i], base_ft: null });
    }
  }

  // Temperature/dewpoint: TT/DD or TT/DDd (dewpoint may be negative "M")
  const td = tokens.find(t => /^M?\d{2}\/M?\d{2}$/.test(t));
  if (td) {
    const [t, d] = td.split('/');
    out.temp_c = parseInt(t.replace('M', '-'), 10);
    out.dewpoint_c = parseInt(d.replace('M', '-'), 10);
  }

  // Altimeter: A2992 or Q1013
  const alt = tokens.find(t => /^A\d{4}$/.test(t));
  const qnh = tokens.find(t => /^Q\d{4}$/.test(t));
  if (alt) out.altimeter_inhg = parseInt(alt.slice(1), 10) / 100;
  if (qnh) out.altimeter_hpa = parseInt(qnh.slice(1), 10) / 10;

  out.flight_category = decodeFlightCategory({
    ceilingFt: out.ceiling_ft ?? null,
    visibilitySm: out.visibility_statute_mi ?? null,
  });
  return out;
}

// Parse TAF summary fields minimally.
export function parseTaf(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const out = { raw: raw.trim() };
  const tokens = out.raw.split(/\s+/);
  const station = tokens.find(t => /^[A-Z]{4}$/.test(t));
  if (station) out.station = station;
  // validity period like 1918/2024 or 191800/202400
  const vm = out.raw.match(/(\d{4,6})\/(\d{4,6})/);
  if (vm) out.validity = vm[0];
  // collect wind/weather similarly
  const windTok = tokens.find(t => /^(\d{3}|VRB)\d{2,3}(G\d{2,3})?(KT|MPS)/.test(t));
  if (windTok) out.wind_raw = windTok;
  const wxTokens = tokens.filter(t => /^(-|\+|VC)?(TS|SH|FZ|MI|BC|DR|BL|PR)?(RA|DZ|SN|BR|FG|HZ|FU|DU|SA|SQ|FC|SS|DS|VA)/.test(t));
  if (wxTokens.length) {
    out.weather_codes = wxTokens;
    out.weather = wxTokens.map(decodeWxCode).filter(Boolean).join(', ');
  }
  return out;
}
