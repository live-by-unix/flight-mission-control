// Aviation Mission Control — main application orchestrator.
import { initMap, updateMap, refreshRadar } from './map.js';
import { renderTelemetry, fmt, esc } from './telemetry.js';
import { recordObservation, updateCharts } from './charts.js';
import { renderGlossary } from './glossary.js';

const APP_VERSION = '1.1.0';
const TABS = ['mission', 'track', 'weather', 'telemetry', 'raw', 'ref'];
const TAB_LABELS = { mission: 'MISSION CONTROL', track: 'FLIGHT TRACKING', weather: 'WEATHER', telemetry: 'TELEMETRY', raw: 'RAW DATA', ref: 'AVIATION REFERENCE' };

let currentData = null;
let currentFlight = null;
let pollTimer = null;
let pollIntervalMs = 60000;
let pollRemaining = 0;
let pollPaused = false;
let fetching = false;
let countdownTimer = null;

// ---------- init ----------
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('app-version').textContent = APP_VERSION;
  document.getElementById('app-version-foot').textContent = APP_VERSION;
  buildNav();
  buildSamples();
  buildRecentSearches();
  renderGlossary();
  initMap();
  setupEvents();
  // Load last searched flight or default sample
  const last = localStorage.getItem('amc_last_flight');
  if (last) document.getElementById('flight-input').value = last;
  pollIntervalMs = Number(localStorage.getItem('amc_poll') || 60000);
  document.getElementById('poll-interval').value = String(pollIntervalMs);
});

function buildNav() {
  const nav = document.getElementById('main-nav');
  nav.innerHTML = TABS.map(t =>
    `<button class="nav-btn ${t === 'mission' ? 'active' : ''}" data-tab="${t}">${TAB_LABELS[t]}</button>`).join('');
  nav.addEventListener('click', (e) => {
    const btn = e.target.closest('.nav-btn');
    if (!btn) return;
    switchTab(btn.dataset.tab);
  });
}

function switchTab(tab) {
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.add('hidden'));
  document.getElementById(`tab-${tab}`).classList.remove('hidden');
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
}

function buildSamples() {
  fetch('/api/samples').then(r => r.json()).then(d => {
    const el = document.getElementById('sample-flights');
    el.innerHTML = d.samples.slice(0, 5).map(s =>
      `<button class="btn-ghost text-[10px]" data-flight="${s.flight}" title="${esc(s.label)} — sample, verified live">${s.flight}</button>`).join('');
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-flight]');
      if (b) { document.getElementById('flight-input').value = b.dataset.flight; search(b.dataset.flight); }
    });
  }).catch(() => {});
}

function buildRecentSearches() {
  const recents = JSON.parse(localStorage.getItem('amc_recents') || '[]');
  const el = document.getElementById('recent-searches');
  el.innerHTML = recents.length ? '<span class="text-slate-500">RECENT:</span>' + recents.map(f =>
    `<button class="btn-ghost text-[10px]" data-r="${f}">${f}</button>`).join('') : '';
  el.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => {
    document.getElementById('flight-input').value = b.dataset.r; search(b.dataset.r);
  }));
}

function saveRecent(flight) {
  let recents = JSON.parse(localStorage.getItem('amc_recents') || '[]');
  recents = [flight, ...recents.filter(f => f !== flight)].slice(0, 8);
  localStorage.setItem('amc_recents', JSON.stringify(recents));
  buildRecentSearches();
}

function setupEvents() {
  document.getElementById('flight-form').addEventListener('submit', (e) => {
    e.preventDefault();
    search(document.getElementById('flight-input').value);
  });
  document.getElementById('btn-refresh').addEventListener('click', () => { if (currentFlight) fetchFlight(currentFlight); });
  document.getElementById('btn-pause').addEventListener('click', togglePause);
  document.getElementById('poll-interval').addEventListener('change', (e) => {
    pollIntervalMs = Number(e.target.value);
    localStorage.setItem('amc_poll', String(pollIntervalMs));
    restartPolling();
  });
  document.getElementById('json-search').addEventListener('input', renderRawJson);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stopPolling(); }
    else if (currentFlight && !pollPaused) { startPolling(); }
  });
}

function togglePause() {
  pollPaused = !pollPaused;
  document.getElementById('btn-pause').textContent = pollPaused ? '▶' : '⏸';
  if (pollPaused) stopPolling(); else if (currentFlight) startPolling();
}

// ---------- polling ----------
function startPolling() {
  stopPolling();
  if (pollIntervalMs <= 0) return;
  pollRemaining = pollIntervalMs / 1000;
  countdownTimer = setInterval(() => {
    if (document.hidden || pollPaused) return;
    pollRemaining -= 1;
    updateCountdown();
    if (pollRemaining <= 0) {
      if (currentFlight && !fetching) fetchFlight(currentFlight);
      pollRemaining = pollIntervalMs / 1000;
    }
  }, 1000);
}
function stopPolling() { if (pollTimer) clearInterval(pollTimer); pollTimer = null; if (countdownTimer) clearInterval(countdownTimer); countdownTimer = null; }
function restartPolling() { stopPolling(); startPolling(); }
function updateCountdown() {
  const el = document.getElementById('poll-countdown');
  if (!el) return;
  if (pollIntervalMs <= 0) { el.textContent = 'OFF'; return; }
  if (pollPaused) { el.textContent = 'PAUSED'; return; }
  const m = Math.floor(pollRemaining / 60), s = Math.floor(pollRemaining % 60);
  el.textContent = `${m}:${String(s).padStart(2, '0')}`;
}

// ---------- search / fetch ----------
async function search(flight) {
  const f = (flight || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!f) return;
  currentFlight = f;
  localStorage.setItem('amc_last_flight', f);
  saveRecent(f);
  document.getElementById('flight-input').value = f;
  await fetchFlight(f);
  startPolling();
}

async function fetchFlight(flight) {
  if (fetching) return;
  fetching = true;
  const errPanel = document.getElementById('error-panel');
  errPanel.classList.add('hidden');
  try {
    const res = await fetch(`/api/track/${encodeURIComponent(flight)}`, { headers: { 'Accept': 'application/json' } });
    const data = await res.json().catch(() => null);
    if (!data) throw new Error(`HTTP ${res.status}: invalid response`);
    if (res.status === 429) throw new Error('Rate limited by upstream — retrying shortly');
    if (res.status === 400) throw new Error(data.error || 'Invalid flight number');
    if (res.status === 404) throw new Error(data.error || `Flight ${flight} not found`);
    if (!data.success && !data.data) throw new Error(data.error || `HTTP ${res.status}`);
    currentData = data;
    renderAll(data);
    document.getElementById('last-update').textContent =
      `Last update: ${new Date(data.generated_at).toLocaleTimeString()} · next poll in progress`;
  } catch (e) {
    errPanel.classList.remove('hidden');
    document.getElementById('error-message').textContent = e.message;
    document.getElementById('error-detail').textContent =
      'Check the flight number or try again. Some providers may be temporarily unavailable.';
    console.error('Track error:', e);
  } finally {
    fetching = false;
  }
}

// ---------- rendering ----------
function renderAll(d) {
  renderStatusStrip(d);
  renderEta(d);
  renderRoute(d);
  renderAlerts(d);
  renderTrackSummary(d);
  renderSchedule(d);
  renderFaa(d);
  renderWeather(d);
  renderTelemetrySection(d);
  renderRawJson();
  renderMap(d);
}

function providerBadge(p) {
  const s = p?.status || 'unknown';
  const labels = { success: 'OK', partial: 'PARTIAL', unavailable: 'N/A', rate_limited: 'RATE-LIMITED', error: 'ERR', unknown: '?' };
  return `<span class="provider-badge pb-${s}">${labels[s] || s.toUpperCase()}</span>`;
}

function renderStatusStrip(d) {
  const el = document.getElementById('status-strip');
  el.classList.remove('hidden');
  const p = d.providers || {};
  const stale = d.calculations?.position_stale;
  el.innerHTML = `
    <span>DATA SOURCES:</span>
    <span>AIRLABS ${providerBadge(p.airlabs)}</span>
    <span>ADS-B ${providerBadge(p.airplanes_live)}</span>
    <span>WX ${providerBadge(p.weather)}</span>
    <span>FAA ${providerBadge(p.faa)}</span>
    ${stale ? '<span class="t-amber">⚠ STALE POSITION</span>' : ''}
    <span class="ml-auto t-dim">${d.elapsed_ms}ms</span>`;
}

function renderEta(d) {
  const eta = d.eta || {};
  const calc = d.calculations || {};
  const al = d.data?.airlabs || {};
  const w = document.getElementById('eta-wheels');
  const g = document.getElementById('eta-gate');

  // Scheduled times from AirLabs — official airline schedule, NOT estimates.
  const schedArr = al.arr_time_utc ? new Date(al.arr_time_utc.includes('T') ? al.arr_time_utc : al.arr_time_utc.replace(' ', 'T') + 'Z') : null;
  const schedStr = schedArr ? schedArr.toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : null;
  const schedRef = schedStr ? `<div class="mt-1 text-[10px] text-slate-500">Scheduled arrival (airline): <span class="num">${esc(schedStr)}</span></div>` : '';

  const onGround = calc.flight_phase === 'On Ground / Taxiing';
  const etaNote = onGround
    ? 'Aircraft on ground — wheels-down ETA activates after takeoff.'
    : (eta.unavailable_reason || 'Insufficient data for estimate');

  if (eta.wheels_down) {
    w.textContent = fmtTime(eta.wheels_down);
    w.className = 'text-2xl text-cyan-300 num';
    document.getElementById('eta-wheels-sub').innerHTML =
      `in ~${eta.minutes_remaining_wheels_down} min · base ${eta.base_minutes}m + approach ${eta.approach_buffer}m + wx ${eta.weather_buffer}m`;
  } else {
    w.textContent = onGround ? 'GND' : 'N/A';
    w.className = `text-2xl ${onGround ? 'text-emerald-400' : 'text-slate-500'}`;
    document.getElementById('eta-wheels-sub').innerHTML = `${esc(etaNote)}${schedRef}`;
  }
  if (eta.gate_arrival) {
    g.textContent = fmtTime(eta.gate_arrival);
    g.className = 'text-2xl text-cyan-300 num';
    document.getElementById('eta-gate-sub').innerHTML =
      `in ~${eta.minutes_remaining_gate} min · + taxi ${eta.taxi_buffer}m${gateInfo(d)}`;
  } else {
    g.textContent = onGround ? 'GND' : 'N/A';
    g.className = `text-2xl ${onGround ? 'text-emerald-400' : 'text-slate-500'}`;
    document.getElementById('eta-gate-sub').innerHTML = `${esc(etaNote)}${schedRef}`;
  }

  // status
  const status = deriveStatus(d);
  document.getElementById('flight-status').innerHTML = `<span class="${status.cls}">${status.label}</span>`;
  document.getElementById('flight-status-sub').textContent = status.sub || '';

  // detail panel
  const det = document.getElementById('eta-detail');
  if (eta.wheels_down) {
    det.classList.remove('hidden');
    const reasons = (eta.reasons || []).map(r => `<li>${esc(r)}</li>`).join('');
    det.innerHTML = `
      <div class="text-[10px] tracking-widest text-slate-500 mb-1">ETA CALCULATION BREAKDOWN <span class="t-amber">(not official)</span></div>
      <div class="grid md:grid-cols-3 gap-2 text-xs">
        <div>Base flight time: <b class="num">${eta.base_minutes} min</b> (${calc.remaining_nm ?? '—'} NM ÷ GS)</div>
        <div>Approach buffer: <b class="num">+${eta.approach_buffer} min</b></div>
        <div>Weather buffer: <b class="num">+${eta.weather_buffer} min</b></div>
        <div>Taxi-in buffer: <b class="num">+${eta.taxi_buffer} min</b></div>
        <div>Generated: <b class="num">${new Date(eta.generated_at).toLocaleTimeString()}</b></div>
        <div>UTC wheels-down: <b class="num">${eta.wheels_down}</b></div>
      </div>
      ${reasons ? `<div class="mt-2 text-amber-300">Weather spacing reasons:<ul class="list-disc ml-4">${reasons}</ul></div>` : ''}
      ${eta.weather_detail?.note ? `<div class="mt-1 t-dim">${esc(eta.weather_detail.note)}</div>` : ''}
      ${eta.sfo_note ? `<div class="mt-2 p-2 border border-amber-900/50 rounded bg-amber-950/20 text-amber-200">${esc(eta.sfo_note.note)}</div>` : ''}
      <div class="mt-2 t-dim">${esc(eta.disclaimer || '')}</div>`;
  } else {
    det.classList.add('hidden');
  }
}

function fmtTime(iso) {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function gateInfo(d) {
  const al = d.data?.airlabs || {};
  const term = al.arr_terminal ? `Terminal ${esc(al.arr_terminal)}` : '';
  const gate = al.arr_gate ? `Gate ${esc(al.arr_gate)}` : '';
  const bits = [term, gate].filter(Boolean).join(' · ');
  return bits ? ` · ${bits}` : '';
}

function deriveStatus(d) {
  const al = d.data?.airlabs || {};
  const ac = d.data?.airplanes_live?.aircraft;
  const s = (al.status || '').toLowerCase();
  if (/cancel/.test(s)) return { label: 'CANCELLED', cls: 't-red', sub: 'Per AirLabs' };
  if (/divert/.test(s)) return { label: 'DIVERTED', cls: 't-amber', sub: al.diverted_to || '' };
  if (/landed|arrived/.test(s)) return { label: 'LANDED', cls: 't-green', sub: '' };
  // On-ground detection: alt_baro may be the string "ground" or a low value
  // with low groundspeed. Requires BOTH indicators — never inferred from one field.
  const altRaw = ac?.alt_baro;
  const altNum = altRaw === 'ground' ? 0 : (altRaw != null ? Number(altRaw) : null);
  const gsNum = ac?.gs != null ? Number(ac.gs) : null;
  const onGround = ac && (altRaw === 'ground' || (altNum !== null && altNum <= 100 && gsNum !== null && gsNum < 60));
  if (onGround) {
    return { label: 'ON GROUND', cls: 't-green', sub: /sched|expect/.test(s) ? 'Not yet departed' : 'ADS-B position' };
  }
  if (/sched|expect/.test(s) && !ac) return { label: 'SCHEDULED', cls: 't-slate', sub: al.dep_estimated_utc || '' };
  if (/en.?route|departed/.test(s) || ac) return { label: 'EN ROUTE', cls: 't-cyan', sub: al.status || '' };
  if (/delay/.test(s)) return { label: 'DELAYED', cls: 't-amber', sub: al.delay ? `+${al.delay}m` : '' };
  if (al.dep_time || al.arr_time) return { label: 'SCHEDULED', cls: 't-slate', sub: '' };
  return { label: 'UNKNOWN', cls: 't-slate', sub: '' };
}

function renderRoute(d) {
  const calc = d.calculations || {};
  const ap = d.data?.airports || {};
  const al = d.data?.airlabs || {};
  const ac = d.data?.airplanes_live?.aircraft;
  const dep = ap.departure, arr = ap.destination;

  document.getElementById('fp-flight').textContent = d.flight || '';
  document.getElementById('dep-code').textContent = dep?.iata || al.dep_iata || '—';
  document.getElementById('arr-code').textContent = arr?.iata || al.arr_iata || '—';
  document.getElementById('dep-name').textContent = dep?.name || al.dep_name || '';
  document.getElementById('arr-name').textContent = arr?.name || al.arr_name || '';

  const fmtSchedule = (iso) => {
    if (!iso) return '';
    const dt = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
    return isNaN(dt) ? '' : dt.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };
  document.getElementById('dep-time').textContent = fmtSchedule(al.dep_time_utc || al.dep_estimated_utc);
  document.getElementById('arr-time').textContent = fmtSchedule(al.arr_time_utc || al.arr_estimated_utc);

  const pct = calc.progress_percent;
  const marker = document.getElementById('route-marker');
  if (pct != null) {
    document.getElementById('route-bar').style.width = `${pct}%`;
    marker.style.left = `${pct}%`;
    marker.style.transform = 'translateX(-50%)';
    document.getElementById('route-pct').textContent = `${pct}% complete`;
  } else {
    marker.style.left = '0%';
    document.getElementById('route-pct').textContent = 'position unavailable';
  }
  document.getElementById('dep-dist').textContent = calc.distance_from_departure_nm != null ? `${calc.distance_from_departure_nm} NM` : '';
  document.getElementById('arr-dist').textContent = calc.remaining_nm != null ? `${calc.remaining_nm} NM remaining` : '';

  // Flight-plan stat strip
  const gs = ac?.gs, alt = ac?.alt_baro;
  const stats = [
    ['TRAVELED', calc.distance_from_departure_nm != null ? `${calc.distance_from_departure_nm} NM` : '—'],
    ['REMAINING', calc.remaining_nm != null ? `${calc.remaining_nm} NM` : '—'],
    ['ROUTE', calc.total_route_nm != null ? `${calc.total_route_nm} NM` : '—'],
    ['PROGRESS', pct != null ? `${pct}%` : '—'],
    ['GS', gs != null ? `${Math.round(gs)} kt` : '—'],
    ['ALT', alt === 'ground' ? 'GND' : alt != null ? `${Math.round(alt).toLocaleString()} ft` : '—'],
  ];
  document.getElementById('fp-stats').innerHTML = stats.map(([k, v]) =>
    `<div class="border border-slate-800 rounded px-2 py-1 bg-[#0a0e13]"><div class="text-[8px] tracking-widest text-slate-500">${k}</div><div class="num text-[11px] text-slate-200">${esc(String(v))}</div></div>`).join('');

  const pos = document.getElementById('ac-position');
  if (ac && ac.lat != null) {
    pos.innerHTML = `Aircraft: <span class="num">${ac.lat.toFixed(4)}°, ${ac.lon.toFixed(4)}°</span> · Phase: <span class="t-cyan">${esc(calc.flight_phase || 'Unknown')}</span>${calc.position_stale ? ' · <span class="t-amber">stale</span>' : ''}`;
  } else {
    pos.textContent = `Phase: ${calc.flight_phase || 'Unknown'} — no live position`;
  }
  document.getElementById('route-phase').innerHTML = calc.flight_phase
    ? `<span class="phase-chip">${esc(calc.flight_phase)}</span>${calc.flight_phase_reason ? ` <span class="t-dim">${esc(calc.flight_phase_reason)}</span>` : ''}`
    : '';
}

function renderAlerts(d) {
  const el = document.getElementById('alerts-panel');
  const alerts = [];
  const faa = d.data?.faa?.airports || [];
  for (const a of faa) {
    const cat = (a.category || '').toLowerCase();
    const label = `${a.airport_code}${a.direction ? ' ' + a.direction.toLowerCase() : ''}`;
    if (/clos|stop/.test(cat)) alerts.push({ sev: 'red', text: `${a.category.toUpperCase()} — ${label}${a.reason ? ': ' + a.reason : ''}` });
    else if (/delay|flow/.test(cat)) alerts.push({ sev: 'amber', text: `${a.category.toUpperCase()} — ${label}${a.avg_delay ? ` avg ${a.avg_delay}` : ''}${a.reason ? ` (${a.reason})` : ''}` });
  }
  const eta = d.eta || {};
  if ((eta.weather_buffer || 0) > 0) alerts.push({ sev: 'amber', text: `Destination weather spacing: +${eta.weather_buffer} min` });
  const wx = d.data?.weather?.destination?.metar?.parsed;
  const gusts = wx?.wind_gust_kt;
  if (gusts && gusts >= 25) alerts.push({ sev: 'amber', text: `Strong gusts at destination: ${gusts} kt` });
  if (wx && wx.visibility_statute_mi != null && wx.visibility_statute_mi < 4)
    alerts.push({ sev: 'amber', text: `Low visibility at destination: ${wx.visibility_statute_mi} SM` });

  if (!alerts.length) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const cls = { red: 't-red', amber: 't-amber' };
  el.innerHTML = `<div class="text-[10px] tracking-widest text-slate-500 mb-1">OPERATIONAL ALERTS</div>` +
    alerts.map(a => `<div class="${cls[a.sev]}">⚠ ${esc(a.text)}</div>`).join('');
}

function renderTrackSummary(d) {
  const el = document.getElementById('track-summary');
  const al = d.data?.airlabs || {};
  const ac = d.data?.airplanes_live?.aircraft;
  const items = [
    ['FLIGHT', d.flight],
    ['AIRLINE', al.airline_name || al.airline_iata || '—'],
    ['AIRCRAFT', [al.aircraft_type || ac?.category || ''].filter(Boolean).join(' ') || '—'],
    ['REG', al.reg_number || '—'],
    ['HEX', (al.hex || ac?.hex || '—')],
    ['STATUS', al.status || '—'],
    ['DELAY', al.delay != null ? `${al.delay}m` : '—'],
    ['DURATION', al.duration != null ? `${al.duration}m` : '—'],
  ];
  el.innerHTML = items.map(([k, v]) =>
    `<div class="border border-slate-800 rounded p-2 bg-[#0a0e13]"><div class="text-[9px] tracking-widest text-slate-500">${k}</div><div class="num text-sm">${esc(String(v ?? '—'))}</div></div>`).join('');
}

function renderSchedule(d) {
  const al = d.data?.airlabs || {};
  const el = document.getElementById('schedule-grid');
  const rows = [
    ['DEP SCHED', al.dep_time_utc || al.dep_time],
    ['DEP EST', al.dep_estimated_utc || al.dep_estimated],
    ['DEP GATE', al.dep_gate], ['DEP TERM', al.dep_terminal],
    ['ARR SCHED', al.arr_time_utc || al.arr_time],
    ['ARR EST', al.arr_estimated_utc || al.arr_estimated],
    ['ARR GATE', al.arr_gate], ['ARR TERM', al.arr_terminal],
  ];
  el.innerHTML = rows.map(([k, v]) =>
    `<div class="border border-slate-800 rounded p-2 bg-[#0a0e13]"><div class="text-[9px] tracking-widest text-slate-500">${k}</div><div class="num">${esc(String(v ?? '—'))}</div></div>`).join('');
}

function renderFaa(d) {
  const el = document.getElementById('faa-alerts');
  const faa = d.data?.faa;
  if (!faa) { el.innerHTML = '<div class="t-dim">FAA NAS status unavailable.</div>'; return; }
  const airports = faa.airports || [];
  if (!airports.length) { el.innerHTML = '<div class="t-dim">No specific advisories for departure/destination airports.</div>'; return; }
  el.innerHTML = airports.map(a => `
    <div class="border border-slate-800 rounded p-2 bg-[#0a0e13]">
      <div class="font-bold">${esc(a.airport_code)} <span class="t-dim font-normal">${esc(a.direction || '')}</span></div>
      <div class="text-[10px]"><span class="t-dim">${esc(a.category)}:</span> ${esc(a.reason || '')}</div>
      ${a.avg_delay ? `<div class="text-[10px]"><span class="t-dim">Avg delay:</span> ${esc(a.avg_delay)} · <span class="t-dim">Max:</span> ${esc(a.max_delay || '—')}</div>` : ''}
      ${(a.trend || a.details?.Trend) ? `<div class="text-[10px] t-amber">Trend: ${esc(a.trend || a.details.Trend)}</div>` : ''}
    </div>`).join('');
}

function renderWeather(d) {
  const wx = d.data?.weather || {};
  renderWxPanel('wx-dep', 'DEPARTURE', wx.departure, d.data?.airports?.departure);
  renderWxPanel('wx-arr', 'DESTINATION', wx.destination, d.data?.airports?.destination);
  // glossary codes
  const codes = { RA: 'Rain', DZ: 'Drizzle', SN: 'Snow', TS: 'Thunderstorm', FG: 'Fog', BR: 'Mist', SH: 'Showers', VCTS: 'TS in vicinity' };
  document.getElementById('wx-glossary').innerHTML = Object.entries(codes).map(([k, v]) =>
    `<div><span class="wx-code">${k}</span> <span class="t-dim">${v}</span></div>`).join('');
}

function renderWxPanel(elId, label, wx, airport) {
  const el = document.getElementById(elId);
  if (!wx || !wx.available) {
    el.innerHTML = `<div class="text-[10px] tracking-widest text-slate-500 mb-2">${label} WX</div><div class="t-dim text-xs">No weather data${airport ? ` for ${airport.iata}` : ''}.</div>`;
    return;
  }
  const code = airport?.iata || wx.icao;
  const m = wx.metar?.parsed, t = wx.taf?.parsed;
  const cat = m?.flight_category || 'VFR';
  el.innerHTML = `
    <div class="flex items-center justify-between mb-2">
      <div class="text-[10px] tracking-widest text-slate-500">${label} — ${code}</div>
      <span class="wx-${cat} font-bold text-xs">${cat}</span>
    </div>
    <div class="grid grid-cols-2 md:grid-cols-3 gap-2 text-xs mb-2">
      ${wxItem('TEMP', m ? `${m.temp_c}°C` : '—')}
      ${wxItem('DEWPT', m ? `${m.dewpoint_c}°C` : '—')}
      ${wxItem('WIND', m?.wind_raw || '—')}
      ${wxItem('GUST', m?.wind_gust_kt ? `${m.wind_gust_kt} kt` : '—')}
      ${wxItem('VIS', m?.visibility_statute_mi != null ? `${m.visibility_statute_mi} SM` : '—')}
      ${wxItem('CEILING', m?.ceiling_ft ? `${m.ceiling_ft} ft` : '—')}
      ${wxItem('ALTIMETER', m?.altimeter_inhg ? `${m.altimeter_inhg} inHg` : (m?.altimeter_hpa ? `${m.altimeter_hpa} hPa` : '—'))}
      ${wxItem('WX', m?.weather || '—')}
    </div>
    ${m?.clouds?.length ? `<div class="text-[10px] mb-2"><span class="t-dim">CLOUDS:</span> ${m.clouds.map(c => `${c.cover} ${c.base_ft ? c.base_ft + 'ft' : ''}`).join(', ')}</div>` : ''}
    <details class="text-xs"><summary class="cursor-pointer text-cyan-400">RAW METAR</summary><pre class="mt-1 bg-[#0a0e13] p-2 rounded text-[10px] overflow-x-auto">${esc(wx.metar?.raw || 'N/A')}</pre></details>
    <details class="text-xs mt-1"><summary class="cursor-pointer text-cyan-400">RAW TAF</summary><pre class="mt-1 bg-[#0a0e13] p-2 rounded text-[10px] overflow-x-auto">${esc(wx.taf?.raw || 'N/A')}</pre></details>`;
}
function wxItem(k, v) { return `<div class="border border-slate-800 rounded p-1.5 bg-[#0a0e13]"><div class="text-[9px] tracking-widest text-slate-500">${k}</div><div class="num">${esc(String(v))}</div></div>`; }

function renderTelemetrySection(d) {
  const el = document.getElementById('telemetry-grid');
  const ac = d.data?.airplanes_live;
  el.innerHTML = renderTelemetry(ac, d.calculations);
  const aircraft = ac?.aircraft;
  recordObservation(aircraft);
  updateCharts();
}

function renderMap(d) {
  updateMap({
    flight: d.flight,
    aircraft: d.data?.airplanes_live?.aircraft,
    depAirport: d.data?.airports?.departure,
    arrAirport: d.data?.airports?.destination,
  });
}

// ---------- raw JSON ----------
let rawFilter = '';
function renderRawJson() {
  if (!currentData) { document.getElementById('raw-json').textContent = 'No data loaded.'; return; }
  const filter = (document.getElementById('json-search')?.value || '').toLowerCase();
  const sections = {
    airlabs: currentData.data?.airlabs,
    airplanes_live: currentData.data?.airplanes_live,
    weather: currentData.data?.weather,
    faa: currentData.data?.faa,
    airports: currentData.data?.airports,
    calculations: currentData.calculations,
    eta: currentData.eta,
    providers: currentData.providers,
  };
  // provider status line
  document.getElementById('provider-status').innerHTML = Object.entries(currentData.providers || {}).map(([k, v]) =>
    `<div><span class="provider-badge pb-${v.status}">${v.status.toUpperCase()}</span> <span class="t-dim">${k}${v.fetched_at ? ' · ' + new Date(v.fetched_at).toLocaleTimeString() : ''}${v.error ? ' · ' + esc(v.error) : ''}</span></div>`).join('');

  let html = '';
  for (const [k, v] of Object.entries(sections)) {
    if (v == null) continue;
    const json = JSON.stringify(v, null, 2);
    if (filter && !json.toLowerCase().includes(filter) && !k.includes(filter)) continue;
    html += `<div class="text-cyan-500 font-bold mt-2">// ${k}</div>` + highlightJson(json, filter);
  }
  document.getElementById('raw-json').innerHTML = html || '<span class="t-dim">No matches.</span>';
}

function highlightJson(json, filter) {
  const escH = esc(json);
  if (!filter) {
    return escH.replace(/("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*")(\s*:)?|\b(true|false|null)\b|-?\d+(\.\d+)?([eE][+-]?\d+)?/g, m => {
      let cls = 'text-slate-300';
      if (m.startsWith('"')) cls = /:$/.test(m.trim()) || m.endsWith('"') && json[json.indexOf(m) + m.length] === ':' ? 'text-cyan-300' : 'text-emerald-300';
      else if (/true|false/.test(m)) cls = 'text-amber-300';
      else if (/null/.test(m)) cls = 'text-slate-500';
      else cls = 'text-violet-300';
      return `<span class="${cls}">${m}</span>`;
    });
  }
  const re = new RegExp(`(${filter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
  return escH.replace(re, '<mark class="bg-amber-500/40 text-black">$1</mark>');
}

function getSection(name) {
  if (!currentData) return null;
  if (name === 'all') return currentData;
  const map = { airlabs: currentData.data?.airlabs, adsb: currentData.data?.airplanes_live, weather: currentData.data?.weather, faa: currentData.data?.faa };
  return map[name] ?? null;
}
window.copySection = function (name) {
  const data = getSection(name);
  if (!data) return;
  navigator.clipboard.writeText(JSON.stringify(data, null, 2));
};
window.downloadAll = function () {
  if (!currentData) return;
  const blob = new Blob([JSON.stringify(currentData, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `flight-${currentFlight || 'data'}-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
};
