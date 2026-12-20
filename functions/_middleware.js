// Global middleware: security headers + CORS for API routes.
export async function onRequest(context) {
  const res = await context.next();
  const headers = new Headers(res.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  // Never let the HTML shell be served stale — asset URLs carry ?v= for busting
  const ct = res.headers.get('Content-Type') || '';
  if (ct.includes('text/html')) {
    headers.set('Cache-Control', 'no-cache, must-revalidate');
  }
  if (new URL(context.request.url).pathname.startsWith('/api/')) {
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
