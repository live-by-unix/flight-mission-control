import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFlightNumber } from '../src/validation.js';

test('normalize: DL452', () => {
  const r = normalizeFlightNumber('DL452');
  assert.equal(r.ok, true);
  assert.equal(r.value, 'DL452');
});

test('normalize: lowercase + whitespace', () => {
  const r = normalizeFlightNumber('  dl 452  ');
  assert.equal(r.ok, true);
  assert.equal(r.value, 'DL452');
});

test('normalize: flight suffix', () => {
  const r = normalizeFlightNumber('ua1234a');
  assert.equal(r.ok, true);
  assert.equal(r.value, 'UA1234A');
});

test('normalize: invalid characters', () => {
  assert.equal(normalizeFlightNumber('DL-452!').ok, false);
  assert.equal(normalizeFlightNumber('DL452<script>').ok, false);
});

test('normalize: too short / too long', () => {
  assert.equal(normalizeFlightNumber('A1').ok, false);
  assert.equal(normalizeFlightNumber('ABCDEFGHI').ok, false);
});

test('normalize: numbers only', () => {
  assert.equal(normalizeFlightNumber('123').ok, false);
});

test('normalize: null/empty', () => {
  assert.equal(normalizeFlightNumber(null).ok, false);
  assert.equal(normalizeFlightNumber('').ok, false);
});
