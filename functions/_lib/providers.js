// Shared provider fetch utilities for Pages Functions.
// All upstream calls go through here: timeouts, safe headers, no credential leakage.

export const PROVIDER_TIMEOUT_MS = 8000;

export class ProviderError extends Error {
  constructor(provider, message, { status = 'error', httpStatus = 502 } = {}) {
    super(message);
    this.provider = provider;
    this.status = status; // success | partial | unavailable | rate_limited | error
    this.httpStatus = httpStatus;
  }
}

export async function fetchJson(url, { headers = {}, timeoutMs = PROVIDER_TIMEOUT_MS, provider = 'unknown' } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'AviationMissionControl/1.0 (flight-tracker; +https://flight-mission-control.pages.dev)',
        ...headers,
      },
      signal: ctrl.signal,
      cf: { cacheTtl: 0 },
    });
    if (res.status === 429) {
      throw new ProviderError(provider, 'Upstream rate limit (429)', { status: 'rate_limited', httpStatus: 429 });
    }
    if (!res.ok) {
      throw new ProviderError(provider, `Upstream HTTP ${res.status}`, { status: 'error', httpStatus: res.status });
    }
    const text = await res.text();
    try {
      return { data: JSON.parse(text), status: res.status };
    } catch {
      throw new ProviderError(provider, 'Upstream returned invalid JSON', { status: 'error' });
    }
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    if (e.name === 'AbortError') {
      throw new ProviderError(provider, `Upstream timeout after ${timeoutMs}ms`, { status: 'unavailable' });
    }
    throw new ProviderError(provider, `Network error: ${e.message}`, { status: 'unavailable' });
  } finally {
    clearTimeout(t);
  }
}

export async function fetchText(url, { headers = {}, timeoutMs = PROVIDER_TIMEOUT_MS, provider = 'unknown' } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'AviationMissionControl/1.0', ...headers },
      signal: ctrl.signal,
      cf: { cacheTtl: 0 },
    });
    if (!res.ok) throw new ProviderError(provider, `Upstream HTTP ${res.status}`, { status: 'error' });
    return await res.text();
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    if (e.name === 'AbortError') throw new ProviderError(provider, `Upstream timeout`, { status: 'unavailable' });
    throw new ProviderError(provider, `Network error: ${e.message}`, { status: 'unavailable' });
  } finally {
    clearTimeout(t);
  }
}
