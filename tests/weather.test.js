import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMetar, parseTaf, decodeWxCode, decodeFlightCategory } from '../src/weather.js';

test('parseMetar: standard METAR', () => {
  const m = parseMetar('KSFO 191856Z 28015G25KT 10SM FEW250 17/12 A3001 RMK AO2');
  assert.equal(m.station, 'KSFO');
  assert.equal(m.wind_dir_deg, 280);
  assert.equal(m.wind_speed_kt, 15);
  assert.equal(m.wind_gust_kt, 25);
  assert.equal(m.visibility_statute_mi, 10);
  assert.equal(m.temp_c, 17);
  assert.equal(m.dewpoint_c, 12);
  assert.ok(Math.abs(m.altimeter_inhg - 30.01) < 0.001);
  assert.equal(m.flight_category, 'VFR');
});

test('parseMetar: IFR conditions', () => {
  const m = parseMetar('KJFK 191851Z 18020KT 1/2SM +TSRA BKN008 OVC015 22/21 A2990');
  assert.equal(m.visibility_statute_mi, 0.5);
  assert.equal(m.ceiling_ft, 800);
  // 0.5 SM visibility is LIFR per FAA criteria (vis <= 1 SM)
  assert.equal(m.flight_category, 'LIFR');
  assert.ok(m.weather_codes.includes('+TSRA'));
});

test('parseMetar: fog LIFR', () => {
  const m = parseMetar('KLAX 191853Z 25008KT 1/4SM FG VV002 18/18 A3005');
  assert.equal(m.flight_category, 'LIFR');
  assert.equal(m.ceiling_ft, 200);
});

test('parseMetar: VRB wind', () => {
  const m = parseMetar('KORD 191856Z VRB03KT 10SM SKC 10/M05 A3010');
  assert.equal(m.wind_dir_deg, 'VRB');
  assert.equal(m.wind_speed_kt, 3);
});

test('parseMetar: null input', () => {
  assert.equal(parseMetar(null), null);
  assert.equal(parseMetar(''), null);
});

test('parseTaf: basic', () => {
  const t = parseTaf('KJFK 191730Z 1918/2024 28015KT P6SM BKN250 FM192000 30020G30KT');
  assert.equal(t.station, 'KJFK');
  assert.equal(t.wind_raw, '28015KT');
});

test('decodeWxCode', () => {
  assert.equal(decodeWxCode('TS'), 'Thunderstorm');
  assert.equal(decodeWxCode('-RA'), 'Rain');
  assert.equal(decodeWxCode('FG'), 'Fog');
});

test('decodeFlightCategory', () => {
  assert.equal(decodeFlightCategory({ ceilingFt: 400, visibilitySm: 10 }), 'LIFR');
  assert.equal(decodeFlightCategory({ ceilingFt: 800, visibilitySm: 2 }), 'IFR');
  assert.equal(decodeFlightCategory({ ceilingFt: 2000, visibilitySm: 4 }), 'MVFR');
  assert.equal(decodeFlightCategory({ ceilingFt: 5000, visibilitySm: 10 }), 'VFR');
});
