// Aviation reference glossary content — rendered into expandable panels.

export const PANELS = [
  {
    id: 'metar',
    title: 'METAR Guide',
    html: `
      <p class="mb-2">A METAR is an hourly (or special) aviation weather observation.</p>
      <div class="grid md:grid-cols-2 gap-3 text-xs">
        <div><b class="text-cyan-400">Station ID</b> — 4-letter ICAO code (e.g. KSFO)</div>
        <div><b class="text-cyan-400">Time</b> — DDHHMMZ (day, UTC hour/min)</div>
        <div><b class="text-cyan-400">Wind</b> — dddffGfmKT: direction (from), speed, gusts. VRB = variable</div>
        <div><b class="text-cyan-400">Visibility</b> — statute miles (SM) or meters (4 digits)</div>
        <div><b class="text-cyan-400">Weather</b> — codes: RA rain, DZ drizzle, TS thunderstorm, FG fog, BR mist, SN snow, SH showers</div>
        <div><b class="text-cyan-400">Clouds</b> — FEW/SCT/BKN/OVC/VV + height in hundreds of feet AGL</div>
        <div><b class="text-cyan-400">Temp/Dewpoint</b> — Celsius, M prefix = negative</div>
        <div><b class="text-cyan-400">Altimeter</b> — A2992 (inHg×100) or Q1013 (hPa×10)</div>
      </div>
      <p class="mt-2 text-slate-400">Intensity prefixes: <b>-</b> light, <b>+</b> heavy, <b>VC</b> vicinity.</p>`,
  },
  {
    id: 'adsb',
    title: 'ADS-B & Mode-S Guide',
    html: `
      <p class="mb-2">ADS-B (Automatic Dependent Surveillance–Broadcast) rebroadcasts GPS position and aircraft state.</p>
      <div class="grid md:grid-cols-2 gap-x-6 gap-y-1 text-xs">
        <div><b class="text-cyan-400">hex</b> — ICAO 24-bit aircraft address</div>
        <div><b class="text-cyan-400">flight</b> — callsign (e.g. DAL452)</div>
        <div><b class="text-cyan-400">alt_baro / alt_geom</b> — barometric vs geometric altitude (ft)</div>
        <div><b class="text-cyan-400">gs / tas / ias / mach</b> — ground, true, indicated airspeed (kt), Mach</div>
        <div><b class="text-cyan-400">track / true_heading</b> — course over ground vs nose direction</div>
        <div><b class="text-cyan-400">baro_rate / geom_rate</b> — vertical speed (ft/min)</div>
        <div><b class="text-cyan-400">squawk</b> — transponder code</div>
        <div><b class="text-cyan-400">nic / nac_p</b> — navigation integrity/accuracy categories</div>
        <div><b class="text-cyan-400">nav_modes / nav_altitude_mcp / nav_qnh</b> — autopilot state</div>
        <div><b class="text-cyan-400">seen / seen_pos</b> — seconds since last message / position</div>
      </div>`,
  },
  {
    id: 'squawk',
    title: 'Squawk Code Guide',
    html: `
      <div class="grid md:grid-cols-2 gap-3 text-xs">
        <div><b class="text-cyan-400">1200</b> — VFR (visual flight rules) operations</div>
        <div><b class="text-cyan-400">7500</b> — Hijack (emergency)</div>
        <div><b class="text-cyan-400">7600</b> — Radio failure</div>
        <div><b class="text-cyan-400">7700</b> — General emergency</div>
        <div><b class="text-cyan-400">7777</b> — Military intercept</div>
        <div><b class="text-cyan-400">7600–7777 range</b> — Assigned by ATC for specific situations</div>
      </div>
      <p class="mt-2 text-amber-400">A squawk code alone is not definitive proof of an emergency — codes can be mistyped, left set, or assigned for training. Always corroborate with ATC advisories and other data.</p>`,
  },
  {
    id: 'sfo',
    title: 'SFO Operations Guide',
    html: `
      <p class="mb-2">San Francisco Intl (KSFO) is a closely-spaced parallel runway (CSPR) airport.</p>
      <div class="grid md:grid-cols-2 gap-3 text-xs">
        <div><b class="text-cyan-400">28L / 28R</b> — Westbound arrival/departure pair (heading ~280°)</div>
        <div><b class="text-cyan-400">1L / 1R</b> — Eastbound arrival/departure pair (heading ~100°)</div>
        <div><b class="text-cyan-400">Parallel approaches</b> — Independent approaches possible in good weather; dependent spacing required in low ceilings/visibility</div>
        <div><b class="text-cyan-400">Wind</b> — Westerly flow favors 28L/28R; strong crosswinds can reduce capacity</div>
        <div><b class="text-cyan-400">Harvey Milk Terminal 1</b> — Boarding Areas B & C (Delta uses C)</div>
        <div><b class="text-cyan-400">International Terminal G</b> — Boarding Areas A, G</div>
      </div>
      <p class="mt-2 text-slate-400">Educational reference only — not live operational instructions. Confirm current runway configuration via FAA NAS status.</p>`,
  },
];

export function renderGlossary(containerId = 'glossary-panels') {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.innerHTML = PANELS.map(p => `
    <details class="panel glossary p-3">
      <summary class="font-bold text-sm">${p.title}</summary>
      <div class="text-xs">${p.html}</div>
    </details>`).join('');
}
