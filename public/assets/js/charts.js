// Chart.js telemetry history — only plots real collected observations.

const charts = {};
const history = []; // {t, alt, gs, vs, hdg}
const MAX_POINTS = 240;

export function recordObservation(ac) {
  if (!ac) return;
  const a = ac.aircraft || ac;
  const obs = {
    t: Date.now(),
    alt: a.alt_baro ?? null,
    gs: a.gs ?? null,
    vs: a.baro_rate ?? null,
    hdg: a.track ?? a.true_heading ?? null,
  };
  // only record if at least one field present
  if (obs.alt === null && obs.gs === null && obs.vs === null) return;
  history.push(obs);
  if (history.length > MAX_POINTS) history.shift();
}

export function getHistory() { return history.slice(); }

function ensureChart(id, label, color, unit) {
  if (charts[id]) return charts[id];
  const ctx = document.getElementById(id);
  if (!ctx) return null;
  charts[id] = new Chart(ctx, {
    type: 'line',
    data: { labels: [], datasets: [{ label, data: [], borderColor: color, borderWidth: 1.5, pointRadius: 0, tension: 0.3, fill: false }] },
    options: {
      responsive: true, animation: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: '#64748b', maxTicksLimit: 6, font: { size: 9 } }, grid: { color: '#1f2937' } },
        y: { ticks: { color: '#64748b', font: { size: 9 } }, grid: { color: '#1f2937' } },
      },
    },
  });
  return charts[id];
}

export function updateCharts() {
  const note = document.getElementById('history-note');
  if (note) {
    note.textContent = history.length
      ? `${history.length} observations · window ${(history[history.length-1].t - history[0].t) / 60000 | 0}m · resets on reload`
      : 'No observations yet';
  }
  const labels = history.map(h => new Date(h.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
  const series = {
    'chart-alt': history.map(h => h.alt),
    'chart-gs': history.map(h => h.gs),
    'chart-vs': history.map(h => h.vs),
    'chart-hdg': history.map(h => h.hdg),
  };
  const colors = { 'chart-alt': '#34d399', 'chart-gs': '#22d3ee', 'chart-vs': '#fbbf24', 'chart-hdg': '#a78bfa' };
  for (const [id, data] of Object.entries(series)) {
    const c = ensureChart(id, id, colors[id]);
    if (!c) continue;
    c.data.labels = labels;
    c.data.datasets[0].data = data;
    c.update('none');
  }
}
