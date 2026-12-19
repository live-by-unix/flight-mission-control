export function onRequestGet() {
  return new Response(JSON.stringify({
    status: 'ok',
    service: 'aviation-mission-control',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  }), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store',
    },
  });
}
