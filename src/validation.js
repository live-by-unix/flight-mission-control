// Flight-number validation and normalization.

const IATA_RE = /^[A-Z0-9]{2}\s?\d{1,4}[A-Z]?$|^[A-Z]{3}\d{1,4}[A-Z]?$/;

// Normalize user input: trim, collapse inner whitespace, uppercase.
// Accepts forms like "dl 452", "DL452", "DL 452A", "UAL123".
export function normalizeFlightNumber(input) {
  if (input === null || input === undefined) return { ok: false, error: 'Flight number is required.' };
  const raw = String(input).trim().toUpperCase().replace(/\s+/g, '');
  if (!raw) return { ok: false, error: 'Flight number is required.' };
  if (raw.length < 3 || raw.length > 7) {
    return { ok: false, error: `Invalid flight number length (${raw.length}).` };
  }
  if (!/^[A-Z0-9]+$/.test(raw)) {
    return { ok: false, error: 'Flight number may only contain letters and digits.' };
  }
  // Must start with 1-3 letters (airline designator) followed by digits,
  // optionally ending with a letter suffix. Single-letter designators exist
  // (e.g. JetBlue "B6" -> B620).
  const m = raw.match(/^([A-Z]{1,3})(\d{1,4})([A-Z])?$/);
  if (!m) {
    return { ok: false, error: 'Invalid format. Expected IATA flight number like DL452, B620, or AA1234.' };
  }
  return { ok: true, value: raw, designator: m[1], number: m[2], suffix: m[3] || '' };
}

// Determine which identifier to use for upstream lookups.
export function flightIdentifiers(flight) {
  // AirLabs accepts flight_iata (e.g. "DL452") or flight_icao (e.g. "DAL452").
  // We pass what the user gave; AirLabs normalizes.
  return { iata: flight.toUpperCase() };
}
