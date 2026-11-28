import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseNumberAt, tokenize, pkey, dkey, isLatin, speakHindi, formatInches, LEXICON } from '../shared/numbers.js';
import { parseUtterance, parseAlternatives } from '../shared/parser.js';
import { checkValue, confusablePartner } from '../shared/validate.js';
import { FIELDS } from '../shared/fields.js';

const num = (text) => {
  const r = parseNumberAt(tokenize(text), 0);
  return r ? r.value : null;
};
const sets = (text) => parseUtterance(text).actions.filter((a) => a.type === 'set').map((a) => [a.field, a.value]);

test('every Hindi number word (Roman and Devanagari) parses to its value', () => {
  let checked = 0;
  for (const [value, words] of Object.entries(LEXICON.HINDI)) {
    for (const w of words) {
      assert.equal(num(w), Number(value), `"${w}" should be ${value}`);
      checked += 1;
    }
  }
  assert.ok(checked > 200, `checked ${checked} spellings`);
});

test('no two Hindi numbers share a Roman phonetic key', () => {
  const seen = new Map();
  for (const [value, words] of Object.entries(LEXICON.HINDI)) {
    for (const w of words.filter(isLatin)) {
      const k = pkey(w);
      if (seen.has(k)) assert.equal(seen.get(k), Number(value), `"${w}" collides with ${seen.get(k)}`);
      seen.set(k, Number(value));
    }
  }
});

test('no two Hindi numbers share a Devanagari phonetic key', () => {
  const seen = new Map();
  for (const [value, words] of Object.entries(LEXICON.HINDI)) {
    for (const w of words.filter((x) => !isLatin(x))) {
      const k = dkey(w);
      if (seen.has(k)) assert.equal(seen.get(k), Number(value), `"${w}" collides with ${seen.get(k)}`);
      seen.set(k, Number(value));
    }
  }
});

test('speech-engine spellings of field names still map to the right field', () => {
  assert.deepEqual(sets('कंथा 14'), [['shoulder', 14]]);
  assert.deepEqual(sets('कंठा सोलह'), [['shoulder', 16]]);
  assert.deepEqual(sets('सी ना 36'), [['chest', 36]]);
  assert.deepEqual(sets('आर महुल साढ़े सोलह'), [['armhole', 16.5]]);
  assert.deepEqual(sets('जांग तेईस'), [['thigh', 23]]);
  assert.deepEqual(sets('kandhaa chaudah'), [['shoulder', 14]]);
  // number variants the recogniser produces
  assert.equal(num('सव्वा तीस'), 30.25);
  assert.equal(num('धाई'), 2.5);
  assert.equal(num('पन्द्रह'), 15);
});

test('fuzzy field matching never swallows commands or numbers', () => {
  assert.deepEqual(parseUtterance('galat').actions, [{ type: 'undo' }]);
  assert.deepEqual(parseUtterance('गलत').actions, [{ type: 'undo' }]);
  assert.deepEqual(parseUtterance('gala galat').actions, [{ type: 'clear', field: 'front_neck' }]);
  assert.deepEqual(parseUtterance('chhattis').actions, [{ type: 'value', value: 36, unit: 'in' }]);
  assert.deepEqual(parseUtterance('save').actions, [{ type: 'save' }]);
});

test('fraction idiom: sava, paune, saadhe, dedh, dhaai, aur aadha, aur paav', () => {
  const cases = [
    ['sava chalees', 40.25], ['सवा चालीस', 40.25], ['sawa 40', 40.25],
    ['paune baais', 21.75], ['पौने बाईस', 21.75], ['paune 22', 21.75],
    ['saadhe battis', 32.5], ['साढ़े बत्तीस', 32.5], ['साढ़े 32', 32.5], ['sadhe 32', 32.5],
    ['dedh', 1.5], ['डेढ़', 1.5], ['dhaai', 2.5], ['ढाई', 2.5],
    ['battis aur aadha', 32.5], ['32 और आधा', 32.5], ['बत्तीस और आधा', 32.5],
    ['chaudah aur paav', 14.25], ['14 और पाव', 14.25],
    ['thirty two and a half', 32.5], ['thirty-two and a half', 32.5], ['22 and a quarter', 22.25],
    ['14 and three quarters', 14.75], ['32 point 5', 32.5], ['thirty two point five', 32.5],
    ['32.5', 32.5], ['32½', 32.5], ['३२.५', 32.5], ['32 1/2', 32.5], ['14¾', 14.75],
    ['aadha', 0.5],
  ];
  for (const [text, expected] of cases) assert.equal(num(text), expected, text);
});

test('English and digit numbers', () => {
  for (let n = 1; n <= 60; n += 1) assert.equal(num(String(n)), n);
  assert.equal(num('thirty six'), 36);
  assert.equal(num('forty'), 40);
  assert.equal(num('fourteen'), 14);
});

test('units: inches ignored, centimetres converted to the nearest quarter inch', () => {
  const [[, chestIn]] = sets('chest 36 inch');
  assert.equal(chestIn, 36);
  const [[, waistCm]] = sets('waist 81 cm');
  assert.equal(waistCm, 32);
});

test('every field alias with every fraction form', () => {
  const forms = [
    ['{n}', 0], ['saadhe {n}', 0.5], ['sava {n}', 0.25], ['paune {n}', -0.25], ['{n} aur aadha', 0.5],
  ];
  let checked = 0;
  for (const [key, field] of Object.entries(FIELDS)) {
    const [lo, hi] = field.bounds;
    const base = Math.round((lo + hi) / 2);
    for (const alias of field.aliases) {
      for (const [tpl, delta] of forms) {
        const text = `${alias} ${tpl.replace('{n}', String(base))}`;
        const got = sets(text);
        assert.equal(got.length, 1, `one value from "${text}" (got ${JSON.stringify(got)})`);
        assert.equal(got[0][0], key, `field for "${text}"`);
        assert.equal(got[0][1], base + delta, `value for "${text}"`);
        checked += 1;
      }
    }
  }
  assert.ok(checked > 400, `checked ${checked} field phrases`);
});

test('a full blouse dictation in Hinglish', () => {
  const text = 'Seena chhattis, kamar battis aur aadha, kandha chaudah, baju paune baais, gala aage saat, gala peeche aath, lambai pandrah';
  assert.deepEqual(sets(text), [
    ['chest', 36], ['waist', 32.5], ['shoulder', 14], ['sleeve_length', 21.75],
    ['front_neck', 7], ['back_neck', 8], ['length', 15],
  ]);
});

test('Web Speech hi-IN style output (Devanagari words with digits)', () => {
  assert.deepEqual(sets('सीना 36 कमर 32 और आधा बाजू पौने 22 सलवार लंबाई 40'), [
    ['chest', 36], ['waist', 32.5], ['sleeve_length', 21.75], ['salwar_length', 40],
  ]);
  assert.deepEqual(sets('छाती छत्तीस, कमर साढ़े बत्तीस'), [['chest', 36], ['waist', 32.5]]);
});

test('English and code-mixed dictation', () => {
  assert.deepEqual(sets('Chest thirty-six, kamar saadhe battis, sleeve twenty-two and a quarter'), [
    ['chest', 36], ['waist', 32.5], ['sleeve_length', 22.25],
  ]);
});

test('Wispr Flow style output: punctuation, capitals, written fractions and English', () => {
  assert.deepEqual(sets('Seena 36, kamar 32 and a half, baju 21.75.'), [['chest', 36], ['waist', 32.5], ['sleeve_length', 21.75]]);
  assert.deepEqual(sets('Chest 36. Waist 32½. Shoulder 14 and a quarter.'), [['chest', 36], ['waist', 32.5], ['shoulder', 14.25]]);
  assert.deepEqual(sets('Length 15 and 1/2'), [['length', 15.5]]);
  assert.deepEqual(sets('Armhole 16 3/4, sleeve round 11 aur 1/4'), [['armhole', 16.75], ['sleeve_round', 11.25]]);
  assert.deepEqual(sets('Shoulder: 14.5"'), [['shoulder', 14.5]]);
  assert.deepEqual(sets('सीना 36, कमर साढ़े 32, बाजू पौने 22।'), [['chest', 36], ['waist', 32.5], ['sleeve_length', 21.75]]);
  const types = (t) => parseUtterance(t).actions.map((a) => a.type);
  assert.deepEqual(types('New customer Meena, blouse.'), ['newCustomer']);
  assert.deepEqual(types('Meena kholo.'), ['openCustomer']);
  assert.deepEqual(types('Delivery Friday. Bhej do.'), ['delivery', 'send']);
});

test('a real Wispr Flow dictation of a whole blouse order (bulleted, Hinglish)', () => {
  // Typed by Wispr Flow from one hands-free dictation of the demo script.
  const text = `naya customer, Priya, blouse:
- seena 36
- kamar 32 aur aadha
- kandha 14.5
- lambai 15
- baaju 11.5
- baaju gehra: 11.5
- armhole: 30
- 13
- gala aage: 7
- gala peeche: 8
- delivery: shukravaar`;
  const summary = parseUtterance(text).actions.map((a) => [a.type, a.field || a.name || a.day || null, a.value ?? null]);
  assert.deepEqual(summary, [
    ['newCustomer', 'Priya', null], ['set', 'chest', 36], ['set', 'waist', 32.5], ['set', 'shoulder', 14.5],
    ['set', 'length', 15], ['set', 'sleeve_length', 11.5], ['set', 'sleeve_round', 11.5], ['set', 'armhole', 30],
    ['value', null, 13], ['set', 'front_neck', 7], ['set', 'back_neck', 8], ['delivery', 'Friday', null],
  ]);
  assert.deepEqual(sets('- seen: 36'), [['chest', 36]]);
  // A later take: Wispr Flow split "battis aur aadha" into "32, aadha".
  assert.deepEqual(sets('kamar: 32, aadha, kandha 14.5'), [['waist', 32.5], ['shoulder', 14.5]]);
  assert.deepEqual(sets('waist 32, half'), [['waist', 32.5]]);
  assert.deepEqual(sets('- kamar 32\n- aadha\n- kandha 14.5'), [['waist', 32.5], ['shoulder', 14.5]]);
  assert.deepEqual(sets('kamar 32 – aadha'), [['waist', 32.5]]);
  // The same audio through Sarvam keeps the Hindi number words, and "paune gyarah" stays 10.75.
  const sarvam = 'बाजू पौने ग्यारह बाजू गहरा साढ़े ग्यारह आर्महोल तीस देन तेरह';
  assert.deepEqual(sets(sarvam), [['sleeve_length', 10.75], ['sleeve_round', 11.5], ['armhole', 30]]);
});

test('corrections: "kamar nahi saadhe teentees" replaces, "kamar galat" clears, "galat" undoes', () => {
  assert.deepEqual(sets('kamar nahi, saadhe taintees'), [['waist', 33.5]]);
  assert.deepEqual(parseUtterance('kamar galat').actions, [{ type: 'clear', field: 'waist' }]);
  assert.deepEqual(parseUtterance('galat').actions, [{ type: 'undo' }]);
  assert.deepEqual(parseUtterance('फिर से').actions, [{ type: 'undo' }]);
});

test('commands: new customer, recall, save, send, delivery, yes/no', () => {
  assert.deepEqual(parseUtterance('naya customer Meena blouse').actions,
    [{ type: 'newCustomer', name: 'Meena', garment: 'blouse' }]);
  assert.deepEqual(parseUtterance('नया कस्टमर सुनीता सूट').actions,
    [{ type: 'newCustomer', name: 'सुनीता', garment: 'suit' }]);
  assert.deepEqual(parseUtterance('purana naap').actions, [{ type: 'recall' }]);
  assert.deepEqual(parseUtterance('save karo').actions, [{ type: 'save' }]);
  assert.deepEqual(parseUtterance('bhej do').actions, [{ type: 'send' }]);
  assert.deepEqual(parseUtterance('delivery shukravar').actions, [{ type: 'delivery', day: 'Friday' }]);
  assert.deepEqual(parseUtterance('डिलीवरी परसों').actions, [{ type: 'delivery', day: 'Day after tomorrow' }]);
  assert.deepEqual(parseUtterance('haan').actions, [{ type: 'yes' }]);
  assert.deepEqual(parseUtterance('नहीं').actions, [{ type: 'no' }]);
});

test('bare values answer a question ("chhattis")', () => {
  assert.deepEqual(parseUtterance('chhattis').actions, [{ type: 'value', value: 36, unit: 'in' }]);
});

test('recogniser alternatives expose the confusable twin', () => {
  const r = parseAlternatives([
    { transcript: 'seena chhabbis', confidence: 0.8 },
    { transcript: 'seena chhattis', confidence: 0.1 },
  ]);
  assert.equal(r.actions[0].value, 26);
  assert.deepEqual(r.actions[0].altValues, [36]);
});

test('confusable guard and range checks', () => {
  assert.equal(confusablePartner(26), 36);
  assert.equal(confusablePartner(36.5), 26.5);
  assert.equal(confusablePartner(31), null);

  // Recogniser torn between 26 and 36 for chest: ask.
  assert.deepEqual(checkValue({ field: 'chest', garment: 'blouse', value: 26, altValues: [36] }),
    { status: 'ask', value: 26, candidates: [26, 36], reason: 'alternatives' });
  // Shoulder "chalees" (40) is impossible, its twin 14 fits: suggest 14.
  assert.equal(checkValue({ field: 'shoulder', garment: 'blouse', value: 40 }).status, 'suggest');
  // Clean value with no doubt: ok.
  assert.equal(checkValue({ field: 'waist', garment: 'blouse', value: 31 }).status, 'ok');
  // Impossible with no twin: out.
  assert.equal(checkValue({ field: 'front_neck', garment: 'blouse', value: 31 }).status, 'out');
  // Big change since last visit: confirm.
  assert.equal(checkValue({ field: 'waist', garment: 'blouse', value: 31, previous: 27 }).status, 'confirm-change');
  // Last visit was 36, heard 26: the twin matches history, ask.
  assert.equal(checkValue({ field: 'chest', garment: 'blouse', value: 26, previous: 36 }).status, 'ask');
  // Garment-specific bounds: a 15-inch length is fine for a blouse, not for a kameez.
  assert.equal(checkValue({ field: 'length', garment: 'blouse', value: 15 }).status, 'ok');
  assert.notEqual(checkValue({ field: 'length', garment: 'suit', value: 15 }).status, 'ok');
});

test('speaking values back in Hindi', () => {
  assert.equal(speakHindi(32.5), 'साढ़े बत्तीस');
  assert.equal(speakHindi(40.25), 'सवा चालीस');
  assert.equal(speakHindi(21.75), 'पौने बाईस');
  assert.equal(speakHindi(1.5), 'डेढ़');
  assert.equal(speakHindi(2.5), 'ढाई');
  assert.equal(speakHindi(36), 'छत्तीस');
  assert.equal(speakHindi(32.5, 'roman'), 'saadhe battees');
  assert.equal(formatInches(32.5), '32½');
  assert.equal(formatInches(21.75), '21¾');
  assert.equal(formatInches(40.25), '40¼');
});
