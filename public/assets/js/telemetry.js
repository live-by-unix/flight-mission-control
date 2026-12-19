// Telemetry grid rendering helpers.

export function fmt(v, unit = '', digits = 0) {
  if (v === 'ground') return 'GND';
  if (v === null || v === undefined || v === '' || Number.isNaN(Number(v))) return 'N/A';
  const n = Number(v);
  const s = digits === 0 ? Math.round(n).toString() : n.toFixed(digits);
  return unit ? `${s} ${unit}` : s;
}

function item(label, value, hint = '') {
  return `<div class="border border-slate-800 rounded p-2 bg-[#0a0e13]">
    <div class="text-[9px] tracking-widest text-slate-500" title="${hint}">${label}</div>
    <div class="num text-sm t-cyan">${value}</div>
  </div>`;
}

export function renderTelemetry(ac) {
  if (!ac) {
    return '<div class="col-span-full text-slate-500 text-xs p-4">No ADS-B telemetry available for this flight.</div>';
  }
  const a = ac.aircraft || ac;
  const gs = a.gs, tas = a.tas, ias = a.ias;
  const vs = a.baro_rate, geomVs = a.geom_rate;

  const groups = [
    {
      title: 'ALTITUDE & AUTOPILOT',
      fields: [
        item('BARO ALT', fmt(a.alt_baro, 'ft'), 'Barometric altitude'),
        item('GEOM ALT', fmt(a.alt_geom, 'ft'), 'Geometric altitude'),
        item('MCP ALT', fmt(a.nav_altitude_mcp, 'ft'), 'Autopilot selected altitude'),
        item('QNH', fmt(a.nav_qnh, 'hPa', 0), 'Altimeter setting'),
        item('NAV MODES', a.nav_modes ? `<span class="text-[11px]">${esc(String(a.nav_modes))}</span>` : 'N/A', 'Active autopilot modes'),
      ],
    },
    {
      title: 'SPEED & AIR DATA',
      fields: [
        item('GS', fmt(gs, 'kt'), 'Ground speed'),
        item('TAS', fmt(tas, 'kt'), 'True airspeed'),
        item('IAS', fmt(ias, 'kt'), 'Indicated airspeed'),
        item('MACH', fmt(a.mach, '', 3), 'Mach number'),
        item('WIND DIR', fmt(a.wd, '°'), 'Wind direction (from)'),
        item('WIND SPD', fmt(a.ws, 'kt'), 'Wind speed'),
        item('OAT', fmt(a.oat, '°C'), 'Outside air temperature'),
        item('TAT', fmt(a.tat, '°C'), 'Total air temperature'),
      ],
    },
    {
      title: 'ATTITUDE & NAVIGATION',
      fields: [
        item('TRACK', fmt(a.track, '°'), 'Track over ground'),
        item('TRUE HDG', fmt(a.true_heading ?? a.heading, '°'), 'True heading'),
        item('MAG HDG', fmt(a.mag_heading, '°'), 'Magnetic heading'),
        item('ROLL', fmt(a.roll, '°', 0), 'Roll angle'),
        item('BARO VS', fmt(vs, 'fpm'), 'Barometric vertical rate'),
        item('GEOM VS', fmt(geomVs, 'fpm'), 'Geometric vertical rate'),
        item('CATEGORY', fmt(a.category), 'ADS-B emitter category'),
      ],
    },
    {
      title: 'TRANSPONDER & GPS',
      fields: [
        item('HEX', fmt(a.hex).toUpperCase(), 'ICAO 24-bit address'),
        item('SQUAWK', fmt(a.squawk), 'Transponder code'),
        item('RSSI', fmt(a.rssi, 'dB'), 'Signal strength'),
        item('NIC', fmt(a.nic, '', 1), 'Navigation integrity category'),
        item('NACp', fmt(a.nac_p, '', 1), 'Navigation accuracy category-pos'),
        item('SEEN POS', fmt(a.seen_pos ?? a.seen, 's'), 'Seconds since last position'),
        item('CALLSIGN', fmt(a.flight).trim(), 'Flight callsign'),
      ],
    },
  ];

  return groups.map(g => `
    <div class="panel p-3">
      <div class="text-[10px] tracking-widest text-slate-500 mb-2">${g.title}</div>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">${g.fields.join('')}</div>
    </div>`).join('');
}

export function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
