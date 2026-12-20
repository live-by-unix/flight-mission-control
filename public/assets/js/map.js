// Leaflet map + RainViewer radar overlay.

let map = null;
let aircraftMarker = null;
let routeLine = null;
let depMarker = null, arrMarker = null;
let radarLayer = null;
let baseLayers = {};
let radarFrames = [];
let radarTimer = null;
let radarFrameIdx = 0;
let radarPlaying = false;
let currentFlightKey = null;
let hasFlownOnce = false;

// Keyless tile sources (CARTO basemaps now require an API key):
//  - Esri Dark Gray Canvas: free raster dark basemap, no key
//  - OpenStreetMap Standard: free light basemap
const TILE_LAYERS = {
  dark: {
    url: 'https://server.arcgisonline.com/arcgis/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    options: { attribution: 'Esri, HERE, Garmin, © OpenStreetMap contributors', maxZoom: 16 },
  },
  osm: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    options: { attribution: '© OpenStreetMap contributors', maxZoom: 19, subdomains: 'abc' },
  },
};
const RAINVIEWER_BASE = 'https://tilecache.rainviewer.com';

const PLANE_HTML = `
  <div class="ac-marker">
    <div class="ac-rot">
      <svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 24 24">
        <path d="M12 1.5 L14.8 9.2 L22.5 12 L14.8 14.8 L12 22.5 L9.2 14.8 L1.5 12 L9.2 9.2 Z"
              fill="#22d3ee" stroke="#0e7490" stroke-width="0.7"/>
        <circle cx="12" cy="12" r="1.6" fill="#0a0e13"/>
      </svg>
    </div>
    <div class="ac-halo"></div>
  </div>`;

const airportIcon = (code, color) => L.divIcon({
  className: '', iconSize: [22, 22], iconAnchor: [11, 11],
  html: `<div class="apt-marker" style="border-color:${color};color:${color}">${code || ''}</div>`,
});

export function initMap(containerId = 'map') {
  if (map) return map;
  map = L.map(containerId, {
    zoomControl: true, attributionControl: true,
    zoomSnap: 0.25, zoomDelta: 0.5,
  }).setView([30, 0], 2);

  baseLayers.dark = L.tileLayer(TILE_LAYERS.dark.url, TILE_LAYERS.dark.options).addTo(map);
  baseLayers.osm = L.tileLayer(TILE_LAYERS.osm.url, TILE_LAYERS.osm.options);
  L.control.layers(
    { 'Dark Canvas': baseLayers.dark, 'OpenStreetMap': baseLayers.osm },
    {}, { position: 'topright', collapsed: true }
  ).addTo(map);
  L.control.scale({ position: 'bottomleft', imperial: true, metric: false }).addTo(map);

  // Radar overlay (keyless RainViewer)
  radarLayer = L.tileLayer('', { opacity: 0.6, zIndex: 10 }).addTo(map);

  document.getElementById('radar-toggle')?.addEventListener('change', (e) => {
    if (e.target.checked) { radarLayer.addTo(map); startRadarPlayback(); }
    else { map.removeLayer(radarLayer); stopRadarPlayback(); }
  });
  document.getElementById('radar-opacity')?.addEventListener('input', (e) => {
    radarLayer.setOpacity(Number(e.target.value) / 100);
  });
  document.getElementById('btn-fit-route')?.addEventListener('click', fitRoute);

  refreshRadar();
  return map;
}

export async function refreshRadar() {
  try {
    const res = await fetch('https://api.rainviewer.com/public/weather-maps.json');
    const data = await res.json();
    const host = data.host || RAINVIEWER_BASE;
    const frames = (data.radar && data.radar.past) || [];
    radarFrames = frames.map(f => `${host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`);
    const latest = frames[frames.length - 1];
    if (latest) {
      radarLayer.setUrl(`${host}${latest.path}/256/{z}/{x}/{y}/2/1_1.png`);
      const t = document.getElementById('radar-time');
      if (t) t.textContent = `RADAR ${new Date(latest.time * 1000).toUTCString().slice(17, 25)}Z`;
    }
  } catch {
    const t = document.getElementById('radar-time');
    if (t) t.textContent = 'RADAR UNAVAILABLE';
  }
}

function startRadarPlayback() {
  if (radarFrames.length < 2) return;
  stopRadarPlayback();
  radarPlaying = true;
  radarTimer = setInterval(() => {
    if (!radarPlaying || radarFrames.length < 2) return;
    radarFrameIdx = (radarFrameIdx + 1) % radarFrames.length;
    radarLayer.setUrl(radarFrames[radarFrameIdx]);
  }, 800);
}
function stopRadarPlayback() { radarPlaying = false; if (radarTimer) clearInterval(radarTimer); }

function setMarkerRotation(deg) {
  const el = aircraftMarker?.getElement?.();
  const rot = el?.querySelector?.('.ac-rot');
  if (rot) rot.style.transform = `rotate(${deg}deg)`;
}

export function updateMap({ flight, aircraft, depAirport, arrAirport }) {
  if (!map) initMap();

  // Recreate aircraft marker when the flight changes
  if (flight !== currentFlightKey) {
    currentFlightKey = flight;
    hasFlownOnce = false;
    if (aircraftMarker) { map.removeLayer(aircraftMarker); aircraftMarker = null; }
    if (routeLine) { map.removeLayer(routeLine); routeLine = null; }
    if (depMarker) { map.removeLayer(depMarker); depMarker = null; }
    if (arrMarker) { map.removeLayer(arrMarker); arrMarker = null; }
  }

  const hasPos = aircraft && aircraft.lat != null && aircraft.lon != null;
  const pts = [];

  if (depAirport && !depMarker) {
    depMarker = L.marker([depAirport.lat, depAirport.lon], {
      icon: airportIcon(depAirport.iata, '#34d399'),
    }).addTo(map).bindPopup(`<b>${depAirport.iata} — ${depAirport.name}</b><br>${depAirport.city}, ${depAirport.country}`);
  }
  if (arrAirport && !arrMarker) {
    arrMarker = L.marker([arrAirport.lat, arrAirport.lon], {
      icon: airportIcon(arrAirport.iata, '#f87171'),
    }).addTo(map).bindPopup(`<b>${arrAirport.iata} — ${arrAirport.name}</b><br>${arrAirport.city}, ${arrAirport.country}`);
  }
  if (depMarker) pts.push([depAirport.lat, depAirport.lon]);
  if (arrMarker) pts.push([arrAirport.lat, arrAirport.lon]);

  if (hasPos) {
    const lat = Number(aircraft.lat), lon = Number(aircraft.lon);
    const stale = (aircraft.seen_pos ?? aircraft.seen) > 120;
    const altTxt = aircraft.alt_baro === 'ground' ? 'GND' : `${aircraft.alt_baro ?? 'N/A'} ft`;

    if (!aircraftMarker) {
      aircraftMarker = L.marker([lat, lon], {
        icon: L.divIcon({ className: '', iconSize: [34, 34], iconAnchor: [17, 17], html: PLANE_HTML }),
        zIndexOffset: 1000,
      }).addTo(map);
    } else {
      aircraftMarker.setLatLng([lat, lon]);
    }
    const hdg = aircraft.true_heading ?? aircraft.heading ?? aircraft.track ?? 0;
    setMarkerRotation(hdg);
    aircraftMarker.setOpacity(stale ? 0.45 : 1);
    aircraftMarker.setPopupContent(`
      <div style="font-family:monospace;font-size:12px">
        <b style="color:#22d3ee">${(aircraft.flight || '').trim()}</b><br>
        ALT ${altTxt} · GS ${aircraft.gs ?? 'N/A'} kt<br>
        TRK ${aircraft.track ?? 'N/A'}° · VS ${aircraft.baro_rate ?? 'N/A'} fpm<br>
        ${stale ? '<span style="color:#fbbf24">STALE POSITION</span>' : '<span style="color:#34d399">POSITION CURRENT</span>'}
      </div>`);
    pts.push([lat, lon]);
  }

  // Route line
  if (routeLine) { map.removeLayer(routeLine); routeLine = null; }
  if (depAirport && arrAirport) {
    const routePts = hasPos
      ? [[depAirport.lat, depAirport.lon], [Number(aircraft.lat), Number(aircraft.lon)], [arrAirport.lat, arrAirport.lon]]
      : [[depAirport.lat, depAirport.lon], [arrAirport.lat, arrAirport.lon]];
    routeLine = L.polyline(routePts, {
      color: hasPos ? '#22d3ee' : '#164e63',
      weight: hasPos ? 1.5 : 1.5,
      dashArray: hasPos ? '6 4' : '4 6',
      opacity: hasPos ? 0.75 : 0.6,
    }).addTo(map);
  }

  // Fit bounds only on first position fix for a flight (or FIT ROUTE button)
  if (pts.length && !hasFlownOnce) {
    hasFlownOnce = true;
    map.fitBounds(pts, { padding: [40, 40], maxZoom: 8 });
  } else if (pts.length === 0) {
    map.setView([30, 0], 2);
  }
}

export function fitRoute() {
  if (!map) return;
  const bounds = map.getBounds();
  // Refit to all current layers' bounds
  const pts = [];
  [depMarker, arrMarker, aircraftMarker].forEach(m => { if (m) pts.push(m.getLatLng()); });
  if (pts.length > 1) map.fitBounds(pts, { padding: [40, 40] });
  else map.panInside(bounds.getCenter(), { padding: [40, 40] });
}
