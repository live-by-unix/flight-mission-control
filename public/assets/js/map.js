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

const PLANE_SVG = (headingDeg) => {
  const h = headingDeg ?? 0;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24">
    <g transform="rotate(${h} 12 12)">
      <path d="M12 2 L14.5 9.5 L22 12 L14.5 14.5 L12 22 L9.5 14.5 L2 12 L9.5 9.5 Z" fill="#22d3ee" stroke="#0e7490" stroke-width="0.8"/>
    </g></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
};

export function initMap(containerId = 'map') {
  if (map) return map;
  map = L.map(containerId, { zoomControl: true, attributionControl: true })
    .setView([30, 0], 2);
  baseLayers.dark = L.tileLayer(TILE_LAYERS.dark.url, TILE_LAYERS.dark.options).addTo(map);
  baseLayers.osm = L.tileLayer(TILE_LAYERS.osm.url, TILE_LAYERS.osm.options);
  L.control.layers({ 'Dark Canvas': baseLayers.dark, 'OpenStreetMap': baseLayers.osm }).addTo(map);

  // Radar layer placeholder (populated by refreshRadar)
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
    // radar frames + past frames for playback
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

export function updateMap({ aircraft, depAirport, arrAirport, progress }) {
  if (!map) initMap();

  // Clear old
  if (aircraftMarker) { map.removeLayer(aircraftMarker); aircraftMarker = null; }
  if (routeLine) { map.removeLayer(routeLine); routeLine = null; }
  if (depMarker) { map.removeLayer(depMarker); depMarker = null; }
  if (arrMarker) { map.removeLayer(arrMarker); arrMarker = null; }

  const hasPos = aircraft && aircraft.lat != null && aircraft.lon != null;
  const pts = [];

  if (depAirport) {
    depMarker = L.marker([depAirport.lat, depAirport.lon], {
      icon: L.divIcon({
        className: '', iconSize: [18, 18], iconAnchor: [9, 9],
        html: `<div style="width:14px;height:14px;border:2px solid #34d399;border-radius:2px;background:rgba(52,211,153,.2);display:flex;align-items:center;justify-content:center;font-size:8px;color:#34d399">${depAirport.iata || ''}</div>`,
      }),
    }).addTo(map).bindPopup(`<b>${depAirport.iata} — ${depAirport.name}</b><br>${depAirport.city}, ${depAirport.country}`);
    pts.push([depAirport.lat, depAirport.lon]);
  }
  if (arrAirport) {
    arrMarker = L.marker([arrAirport.lat, arrAirport.lon], {
      icon: L.divIcon({
        className: '', iconSize: [18, 18], iconAnchor: [9, 9],
        html: `<div style="width:14px;height:14px;border:2px solid #f87171;border-radius:2px;background:rgba(248,113,113,.2);display:flex;align-items:center;justify-content:center;font-size:8px;color:#f87171">${arrAirport.iata || ''}</div>`,
      }),
    }).addTo(map).bindPopup(`<b>${arrAirport.iata} — ${arrAirport.name}</b><br>${arrAirport.city}, ${arrAirport.country}`);
    pts.push([arrAirport.lat, arrAirport.lon]);
  }

  if (hasPos) {
    const lat = Number(aircraft.lat), lon = Number(aircraft.lon);
    const stale = (aircraft.seen_pos ?? aircraft.seen) > 120;
    const heading = aircraft.true_heading ?? aircraft.heading ?? aircraft.track ?? 0;
    aircraftMarker = L.marker([lat, lon], {
      icon: L.icon({
        iconUrl: PLANE_SVG(heading),
        iconSize: [30, 30], iconAnchor: [15, 15],
      }),
      opacity: stale ? 0.5 : 1,
    }).addTo(map).bindPopup(`
      <b>${aircraft.flight || ''}</b><br>
      ALT ${aircraft.alt_baro ?? 'N/A'} ft · GS ${aircraft.gs ?? 'N/A'} kt<br>
      TRK ${aircraft.track ?? 'N/A'}° · VS ${aircraft.baro_rate ?? 'N/A'} fpm<br>
      ${stale ? '<span style="color:#fbbf24">⚠ STALE POSITION</span>' : 'Position current'}`);
    pts.push([lat, lon]);
  }

  if (depAirport && arrAirport && hasPos) {
    routeLine = L.polyline([
      [depAirport.lat, depAirport.lon],
      [Number(aircraft.lat), Number(aircraft.lon)],
      [arrAirport.lat, arrAirport.lon],
    ], { color: '#22d3ee', weight: 1.5, dashArray: '6 4', opacity: 0.7 }).addTo(map);
  } else if (depAirport && arrAirport) {
    routeLine = L.polyline([
      [depAirport.lat, depAirport.lon],
      [arrAirport.lat, arrAirport.lon],
    ], { color: '#164e63', weight: 1.5, dashArray: '4 6', opacity: 0.6 }).addTo(map);
    pts.push([depAirport.lat, depAirport.lon], [arrAirport.lat, arrAirport.lon]);
  }

  if (pts.length) {
    map.fitBounds(pts, { padding: [30, 30], maxZoom: 8 });
  }
}

export function fitRoute() {
  if (map) map.fitBounds(map.getBounds().pad(0.1));
}
