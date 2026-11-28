import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeCard, decodeCard, cardUrl } from '../shared/card.js';

test('Naap Card round trip keeps name, garment and measurements', () => {
  const card = { name: 'मीना', garment: 'suit', values: { chest: 36, waist: 32.5, salwar_length: 39.75 }, date: '2026-11-28T10:00:00Z' };
  const decoded = decodeCard(encodeCard(card));
  assert.equal(decoded.name, 'मीना');
  assert.equal(decoded.garment, 'suit');
  assert.deepEqual(decoded.values, { chest: 36, waist: 32.5, salwar_length: 39.75 });
  assert.equal(decoded.date, '2026-11-28');
});

test('a card link decodes from the full URL', () => {
  const url = cardUrl('https://example.test', { name: 'Seema', garment: 'blouse', values: { chest: 34 } });
  assert.match(url, /^https:\/\/example\.test\/#card=[A-Za-z0-9_-]+$/);
  assert.equal(decodeCard(url).name, 'Seema');
});

test('junk, unknown fields and impossible values are rejected', () => {
  assert.throws(() => decodeCard('hello'), /not a Naap Card/);
  const sneaky = Buffer.from(JSON.stringify({ v: 1, n: 'X', g: 'blouse', m: { chest: 36, password: 1, waist: 999 } })).toString('base64url');
  assert.deepEqual(decodeCard(sneaky).values, { chest: 36 });
  const empty = Buffer.from(JSON.stringify({ v: 1, n: 'X', g: 'blouse', m: { waist: -2 } })).toString('base64url');
  assert.throws(() => decodeCard(empty), /no measurements/);
});
