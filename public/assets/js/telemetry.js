// Telemetry grid rendering — dense cockpit-style display.
// Every available raw ADS-B field is shown; missing values render as N/A.

export function fmt(v, unit = '', digits = 0) {
  if (v === 'ground') return unit ? 'GND' : 'GND';
  if (v === null || v === undefined || v === '' || Number.isNaN(Number(v))) return 'N/A';
  const n = Number(v);
  const s = digits === 0 ? Math.round(n).toLocaleString() : n.toFixed(digits);
  return unit ? `${s} ${unit}` : s;
}

export function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function cell(label, value, hint = '', accent = '') {
  return `<div class="tel-cell" title="${esc(hint)}">
    <div class="tel-label">${label}</div>
    <div class="tel-value num ${accent}">${value}</div>
  </div>`;
}

function group(title, accentCls, fields) {
  return `<section class="tel-group ${accentCls}">
    <header class="tel-group-title">${title}</header>
    <div class="tel-grid">${fields.join('')}</div>
  </section>`;
}

export function renderTelemetry(ac, calc = null) {
  if (!ac) {
    return `<div class="tel-empty">
      <div class="tel-empty-icon">✈</div>
      <div>No ADS-B telemetry for this flight.</div>
      <div class="tel-empty-sub">Position data appears once the aircraft is tracked by a receiver.</div>
    </div>`;
  }
  const a = ac.aircraft || ac;

  const groups = [
    group('POSITION', 'g-pos', [
      cell('LATITUDE', a.lat != null ? Number(a.lat).toFixed(4) + '°' : 'N/A', 'WGS-84 latitude'),
      cell('LONGITUDE', a.lon != null ? Number(a.lon).toFixed(4) + '°' : 'N/A', 'WGS-84 longitude'),
      cell('TRACK', fmt(a.track, '°'), 'Course over ground'),
      cell('GS', fmt(a.gs, 'kt'), 'Ground speed'),
      cell('CALLSIGN', `<span class="text-[11px]">${esc(String(a.flight || '').trim() || 'N/A')}</span>`, 'Reported callsign'),
    ]),
    group('ALTITUDE & AUTOPILOT', 'g-alt', [
      cell('BARO ALT', fmt(a.alt_baro, 'ft'), 'Barometric altitude'),
      cell('GEOM ALT', fmt(a.alt_geom, 'ft'), 'Geometric altitude (MSL)'),
      cell('MCP ALT', fmt(a.nav_altitude_mcp, 'ft'), 'Autopilot selected altitude'),
      cell('QNH', fmt(a.nav_qnh, 'hPa'), 'Altimeter setting'),
      cell('NAV MODES', a.nav_modes ? `<span class="text-[10px]">${esc(String(a.nav_modes))}</span>` : 'N/A', 'Active FMS modes'),
    ]),
    group('SPEED & AIR DATA', 'g-spd', [
      cell('GS', fmt(a.gs, 'kt'), 'Ground speed'),
      cell('TAS', fmt(a.tas, 'kt'), 'True airspeed'),
      cell('IAS', fmt(a.ias, 'kt'), 'Indicated airspeed'),
      cell('MACH', fmt(a.mach, '', 3), 'Mach number'),
      cell('WIND', a.wd != null || a.ws != null ? `${a.wd ?? '—'}° / ${fmt(a.ws, 'kt')}` : 'N/A', 'Wind direction (from) / speed'),
      cell('OAT', fmt(a.oat, '°C'), 'Outside air temperature'),
      cell('TAT', fmt(a.tat, '°C'), 'Total air temperature'),
    ]),
    group('VERTICAL & ATTITUDE', 'g-vs', [
      cell('BARO VS', fmt(a.baro_rate, 'fpm'), 'Barometric vertical speed'),
      cell('GEOM VS', fmt(a.geom_rate, 'fpm'), 'Geometric vertical speed'),
      cell('TRUE HDG', fmt(a.true_heading ?? a.heading, '°'), 'True heading'),
      cell('MAG HDG', fmt(a.mag_heading, '°'), 'Magnetic heading'),
      cell('ROLL', fmt(a.roll, '°'), 'Roll angle'),
      cell('HDG/TRK Δ', calc?.crab_angle_deg != null ? `${calc.crab_angle_deg > 0 ? '+' : ''}${calc.crab_angle_deg}°` : 'N/A', 'Heading/track difference'),
    ]),
    group('TRANSPONDER & GPS', 'g-xpdr', [
      cell('HEX', `<span class="text-[11px]">${esc(String(a.hex || '').toUpperCase() || 'N/A')}</span>`, 'ICAO 24-bit address'),
      cell('SQUAWK', fmt(a.squawk), 'Transponder code'),
      cell('EMERGENCY', a.emergency && a.emergency !== 'none' ? `<span class="t-red font-bold">${esc(String(a.emergency).toUpperCase())}</span>` : 'none', 'ADS-B emergency flag'),
      cell('CATEGORY', fmt(a.category), 'Emitter category'),
      cell('RSSI', fmt(a.rssi, 'dB', 1), 'Receiver signal strength'),
      cell('NIC', fmt(a.nic, '', 1), 'Navigation integrity category'),
      cell('NACp', fmt(a.nac_p, '', 1), 'Navigation accuracy (position)'),
      cell('SEEN POS', fmt(a.seen_pos ?? a.seen, 's', 1), 'Seconds since last position'),
    ]),
  ];

  // Wind analysis strip from server-side vector math
  let windStrip = '';
  const ws = calc?.speed_summary;
  if (ws && (ws.headwind_kts != null || ws.crosswind_kts != null)) {
    windStrip = `<div class="wind-strip">
      <span class="wind-strip-title">WIND ANALYSIS</span>
      <span>HEADWIND <b class="num ${ws.headwind_kts > 0 ? 't-amber' : 't-green'}">${ws.headwind_kts > 0 ? '+' : ''}${ws.headwind_kts ?? '—'} kt</b></span>
      <span>TAILWIND <b class="num t-green">${ws.tailwind_kts ?? '—'} kt</b></span>
      <span>CROSSWIND <b class="num ${Math.abs(ws.crosswind_kts ?? 0) > 20 ? 't-red' : Math.abs(ws.crosswind_kts ?? 0) > 10 ? 't-amber' : ''}">${ws.crosswind_kts != null ? (ws.crosswind_kts > 0 ? 'R ' : 'L ') + Math.abs(ws.crosswind_kts) : '—'} kt</b></span>
      <span class="t-dim">${esc(ws.wind_note || '')}</span>
    </div>`;
  }

  return windStrip + `<div class="tel-layout">${groups.join('')}</div>`;
}
