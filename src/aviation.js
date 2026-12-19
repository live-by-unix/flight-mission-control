// Airport reference data — ICAO/IATA codes, coordinates, names.
// Coordinates are standard published airport reference values.

export const AIRPORTS = {
  KSFO: { icao: 'KSFO', iata: 'SFO', name: 'San Francisco Intl', city: 'San Francisco', country: 'US', lat: 37.6213, lon: -122.3790 },
  KJFK: { icao: 'KJFK', iata: 'JFK', name: 'John F. Kennedy Intl', city: 'New York', country: 'US', lat: 40.6398, lon: -73.7789 },
  KLAX: { icao: 'KLAX', iata: 'LAX', name: 'Los Angeles Intl', city: 'Los Angeles', country: 'US', lat: 33.9425, lon: -118.4081 },
  KORD: { icao: 'KORD', iata: 'ORD', name: "O'Hare Intl", city: 'Chicago', country: 'US', lat: 41.9742, lon: -87.9073 },
  KMIA: { icao: 'KMIA', iata: 'MIA', name: 'Miami Intl', city: 'Miami', country: 'US', lat: 25.7959, lon: -80.2870 },
  KATL: { icao: 'KATL', iata: 'ATL', name: 'Hartsfield-Jackson Atlanta', city: 'Atlanta', country: 'US', lat: 33.6407, lon: -84.4277 },
  KDFW: { icao: 'KDFW', iata: 'DFW', name: 'Dallas/Fort Worth Intl', city: 'Dallas', country: 'US', lat: 32.8998, lon: -97.0403 },
  KDEN: { icao: 'KDEN', iata: 'DEN', name: 'Denver Intl', city: 'Denver', country: 'US', lat: 39.8561, lon: -104.6737 },
  KSEA: { icao: 'KSEA', iata: 'SEA', name: 'Seattle-Tacoma Intl', city: 'Seattle', country: 'US', lat: 47.4502, lon: -122.3088 },
  KBOS: { icao: 'KBOS', iata: 'BOS', name: 'Logan Intl', city: 'Boston', country: 'US', lat: 42.3656, lon: -71.0096 },
  KIAH: { icao: 'KIAH', iata: 'IAH', name: 'George Bush Intercontinental', city: 'Houston', country: 'US', lat: 29.9844, lon: -95.3414 },
  KLAS: { icao: 'KLAS', iata: 'LAS', name: 'Harry Reid Intl', city: 'Las Vegas', country: 'US', lat: 36.0840, lon: -115.1537 },
  PHNL: { icao: 'PHNL', iata: 'HNL', name: 'Daniel K. Inouye Intl', city: 'Honolulu', country: 'US', lat: 21.3245, lon: -157.9251 },
  EGLL: { icao: 'EGLL', iata: 'LHR', name: 'Heathrow', city: 'London', country: 'GB', lat: 51.4700, lon: -0.4543 },
  EGKK: { icao: 'EGKK', iata: 'LGW', name: 'Gatwick', city: 'London', country: 'GB', lat: 51.1537, lon: -0.1821 },
  LFPG: { icao: 'LFPG', iata: 'CDG', name: 'Charles de Gaulle', city: 'Paris', country: 'FR', lat: 49.0097, lon: 2.5479 },
  EDDF: { icao: 'EDDF', iata: 'FRA', name: 'Frankfurt am Main', city: 'Frankfurt', country: 'DE', lat: 50.0379, lon: 8.5622 },
  EHAM: { icao: 'EHAM', iata: 'AMS', name: 'Amsterdam Schiphol', city: 'Amsterdam', country: 'NL', lat: 52.3105, lon: 4.7683 },
  LEMD: { icao: 'LEMD', iata: 'MAD', name: 'Madrid-Barajas', city: 'Madrid', country: 'ES', lat: 40.4983, lon: -3.5676 },
  LIRF: { icao: 'LIRF', iata: 'FCO', name: 'Leonardo da Vinci-Fiumicino', city: 'Rome', country: 'IT', lat: 41.8003, lon: 12.2389 },
  LSZH: { icao: 'LSZH', iata: 'ZRH', name: 'Zurich', city: 'Zurich', country: 'CH', lat: 47.4647, lon: 8.5492 },
  LOWW: { icao: 'LOWW', iata: 'VIE', name: 'Vienna Intl', city: 'Vienna', country: 'AT', lat: 48.1103, lon: 16.5697 },
  CYYZ: { icao: 'CYYZ', iata: 'YYZ', name: 'Toronto Pearson Intl', city: 'Toronto', country: 'CA', lat: 43.6777, lon: -79.6248 },
  CYVR: { icao: 'CYVR', iata: 'YVR', name: 'Vancouver Intl', city: 'Vancouver', country: 'CA', lat: 49.1967, lon: -123.1815 },
  CYUL: { icao: 'CYUL', iata: 'YUL', name: 'Montréal-Trudeau', city: 'Montreal', country: 'CA', lat: 45.4706, lon: -73.7408 },
  CYYC: { icao: 'CYYC', iata: 'YYC', name: 'Calgary Intl', city: 'Calgary', country: 'CA', lat: 51.1225, lon: -114.0133 },
  OMDB: { icao: 'OMDB', iata: 'DXB', name: 'Dubai Intl', city: 'Dubai', country: 'AE', lat: 25.2532, lon: 55.3657 },
  OERK: { icao: 'OERK', iata: 'RUH', name: 'King Khalid Intl', city: 'Riyadh', country: 'SA', lat: 24.9576, lon: 46.6988 },
  RKSI: { icao: 'RKSI', iata: 'ICN', name: 'Incheon Intl', city: 'Seoul', country: 'KR', lat: 37.4602, lon: 126.4407 },
  RJTT: { icao: 'RJTT', iata: 'HND', name: 'Tokyo Haneda', city: 'Tokyo', country: 'JP', lat: 35.5494, lon: 139.7798 },
  RJAA: { icao: 'RJAA', iata: 'NRT', name: 'Narita Intl', city: 'Tokyo', country: 'JP', lat: 35.7647, lon: 140.3864 },
  VHHH: { icao: 'VHHH', iata: 'HKG', name: 'Hong Kong Intl', city: 'Hong Kong', country: 'HK', lat: 22.3080, lon: 113.9185 },
  ZBAA: { icao: 'ZBAA', iata: 'PEK', name: 'Beijing Capital Intl', city: 'Beijing', country: 'CN', lat: 40.0799, lon: 116.6031 },
  WSSS: { icao: 'WSSS', iata: 'SIN', name: 'Singapore Changi', city: 'Singapore', country: 'SG', lat: 1.3644, lon: 103.9915 },
  WMKK: { icao: 'WMKK', iata: 'KUL', name: 'Kuala Lumpur Intl', city: 'Kuala Lumpur', country: 'MY', lat: 2.7456, lon: 101.7072 },
  VTBS: { icao: 'VTBS', iata: 'BKK', name: 'Suvarnabhumi', city: 'Bangkok', country: 'TH', lat: 13.6900, lon: 100.7501 },
  YSSY: { icao: 'YSSY', iata: 'SYD', name: 'Kingsford Smith', city: 'Sydney', country: 'AU', lat: -33.9461, lon: 151.1772 },
  YMML: { icao: 'YMML', iata: 'MEL', name: 'Melbourne', city: 'Melbourne', country: 'AU', lat: -37.6690, lon: 144.8410 },
  NZAA: { icao: 'NZAA', iata: 'AKL', name: 'Auckland', city: 'Auckland', country: 'NZ', lat: -37.0082, lon: 174.7850 },
  FAOR: { icao: 'FAOR', iata: 'JNB', name: 'O.R. Tambo Intl', city: 'Johannesburg', country: 'ZA', lat: -26.1392, lon: 28.2460 },
  FACT: { icao: 'FACT', iata: 'CPT', name: 'Cape Town Intl', city: 'Cape Town', country: 'ZA', lat: -33.9715, lon: 18.6021 },
  SBGR: { icao: 'SBGR', iata: 'GRU', name: 'São Paulo–Guarulhos', city: 'São Paulo', country: 'BR', lat: -23.4356, lon: -46.4731 },
  MEXC: { icao: 'MEXC', iata: 'MEX', name: 'Benito Juárez Intl', city: 'Mexico City', country: 'MX', lat: 19.4363, lon: -99.0721 },
  SKBO: { icao: 'SKBO', iata: 'BOG', name: 'El Dorado Intl', city: 'Bogotá', country: 'CO', lat: 4.7016, lon: -74.1469 },
  SAEZ: { icao: 'SAEZ', iata: 'EZE', name: 'Ministro Pistarini Intl', city: 'Buenos Aires', country: 'AR', lat: -34.8222, lon: -58.5358 },
  SBGL: { icao: 'SBGL', iata: 'GIG', name: 'Rio Galeão Intl', city: 'Rio de Janeiro', country: 'BR', lat: -22.8100, lon: -43.2506 },
  MMMX: { icao: 'MMMX', iata: 'MEX', name: 'Mexico City Intl', city: 'Mexico City', country: 'MX', lat: 19.4363, lon: -99.0721 },
};

// Resolve airport by ICAO or IATA code.
export function resolveAirport(code) {
  if (!code) return null;
  const c = String(code).toUpperCase().trim();
  if (AIRPORTS[c]) return AIRPORTS[c];
  for (const a of Object.values(AIRPORTS)) {
    if (a.iata === c) return a;
  }
  return null;
}
