import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transliterate, sameName } from '../shared/names.js';
import { parseUtterance } from '../shared/parser.js';

test('names match across Devanagari and Latin script', () => {
  assert.equal(transliterate('मीना'), 'meenaa');
  assert.ok(sameName('मीना', 'Meena'));
  assert.ok(sameName('सुनीता', 'Sunita'));
  assert.ok(sameName('काव्या', 'Kavya'));
  assert.ok(sameName('रेखा देवी', 'Rekha Devi'));
  assert.ok(sameName('Meena', 'Meena Sharma'));
  assert.ok(!sameName('मीना', 'Mona'));
  assert.ok(!sameName('Seema', 'Meena'));
});

test('open a customer by voice, name before or after the command', () => {
  assert.deepEqual(parseUtterance('Meena kholo').actions, [{ type: 'openCustomer', name: 'Meena' }]);
  assert.deepEqual(parseUtterance('मीना का नाप').actions, [{ type: 'openCustomer', name: 'मीना' }]);
  assert.deepEqual(parseUtterance('open Seema').actions, [{ type: 'openCustomer', name: 'Seema' }]);
});

test('a name that sounds like a field is not read as that field without a number', () => {
  // "Meena" is one sound away from "seena" (chest)
  assert.deepEqual(parseUtterance('Meena kholo').actions.map((a) => a.type), ['openCustomer']);
  assert.deepEqual(parseUtterance('कंथा 14').actions.map((a) => [a.field, a.value]), [['shoulder', 14]]);
});
