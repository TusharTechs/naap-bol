// Spoken-number grammar for tailor measurements.
// Handles Hindi number words (Devanagari and Roman/Hinglish spellings),
// English number words, digits (ASCII and Devanagari), and the fraction idiom
// tailors use: sava (+1/4), paune (-1/4), saadhe (+1/2), dedh (1 1/2), dhaai (2 1/2),
// "aur aadha" (+1/2), "aur paav" (+1/4), "point five", "and a half".
// Works in the browser and in Node (pure functions, no dependencies).

// value -> [Roman spellings..., Devanagari spellings...]
const HINDI = {
  1: ['ek', 'aek', 'एक'],
  2: ['do', 'doh', 'दो'],
  3: ['teen', 'tin', 'तीन'],
  4: ['char', 'chaar', 'चार'],
  5: ['paanch', 'panch', 'paach', 'पांच', 'पाँच'],
  6: ['chhah', 'chhe', 'che', 'chah', 'chhai', 'छह', 'छः', 'छे', 'छै'],
  7: ['saat', 'सात'],
  8: ['aath', 'ath', 'aat', 'आठ'],
  9: ['nau', 'nao', 'nou', 'नौ'],
  10: ['das', 'dus', 'दस'],
  11: ['gyarah', 'gyara', 'gyaarah', 'gyaraa', 'ग्यारह'],
  12: ['barah', 'bara', 'baarah', 'baara', 'बारह'],
  13: ['terah', 'tera', 'तेरह'],
  14: ['chaudah', 'chauda', 'chouda', 'chaudha', 'चौदह'],
  15: ['pandrah', 'pandra', 'pandhra', 'पंद्रह', 'पन्द्रह'],
  16: ['solah', 'sola', 'सोलह'],
  17: ['satrah', 'satra', 'sattrah', 'सत्रह'],
  18: ['atharah', 'athara', 'attharah', 'athaarah', 'अठारह', 'अट्ठारह'],
  19: ['unnees', 'unnis', 'unees', 'unis', 'उन्नीस'],
  20: ['bees', 'bis', 'बीस'],
  21: ['ikkees', 'ikkis', 'ikis', 'इक्कीस'],
  22: ['baees', 'bais', 'baais', 'बाईस', 'बाइस'],
  23: ['teis', 'teyis', 'teiss', 'तेईस', 'तेइस'],
  24: ['chaubees', 'chaubis', 'chobis', 'चौबीस'],
  25: ['pachchees', 'pachis', 'pachees', 'pacchis', 'pachchis', 'पच्चीस'],
  26: ['chhabbees', 'chhabbis', 'chabbis', 'chabis', 'chhabis', 'छब्बीस'],
  27: ['sattaees', 'sattais', 'sataees', 'sattaais', 'सत्ताईस', 'सत्ताइस'],
  28: ['atthaees', 'athais', 'atthais', 'athaees', 'अट्ठाईस', 'अठाईस', 'अट्ठाइस'],
  29: ['untees', 'untis', 'unatis', 'unattis', 'उनतीस', 'उन्तीस'],
  30: ['tees', 'tis', 'तीस'],
  31: ['iktees', 'iktis', 'ikatis', 'इकतीस', 'इकत्तीस'],
  32: ['battees', 'battis', 'batis', 'batees', 'बत्तीस'],
  33: ['taintees', 'tentis', 'taintis', 'tetis', 'tetees', 'तैंतीस', 'तेतीस', 'तैतीस'],
  34: ['chautees', 'chautis', 'chontis', 'chauntis', 'chotis', 'चौंतीस', 'चौतीस'],
  35: ['paintees', 'paintis', 'pentis', 'paitis', 'पैंतीस', 'पैतीस'],
  36: ['chhattees', 'chhattis', 'chattis', 'chatis', 'chhatis', 'chatees', 'छत्तीस'],
  37: ['saintees', 'saintis', 'sentis', 'saitis', 'सैंतीस', 'सैतीस'],
  38: ['adtees', 'adtis', 'artis', 'ardtis', 'adatis', 'अड़तीस', 'अडतीस'],
  39: ['untaalees', 'untalis', 'untalees', 'unatalis', 'उनतालीस', 'उन्तालीस'],
  40: ['chaalees', 'chalis', 'chaalis', 'chalees', 'चालीस'],
  41: ['iktaalees', 'iktalis', 'ikatalis', 'इकतालीस'],
  42: ['bayaalees', 'bayalis', 'byalis', 'beyalis', 'bayaalis', 'बयालीस', 'बियालीस'],
  43: ['taitaalees', 'tetalis', 'taitalis', 'tentalis', 'तैंतालीस', 'तेतालीस'],
  44: ['chauvaalees', 'chauvalis', 'chavalis', 'chawalis', 'chaualis', 'चौवालीस', 'चवालीस'],
  45: ['paintaalees', 'paintalis', 'pentalis', 'पैंतालीस'],
  46: ['chhiyaalees', 'chhiyalis', 'chiyalis', 'chhiyalees', 'छियालीस'],
  47: ['saintaalees', 'saintalis', 'sentalis', 'सैंतालीस'],
  48: ['adtaalees', 'adtalis', 'artalis', 'adatalis', 'अड़तालीस', 'अडतालीस'],
  49: ['unchaas', 'unchas', 'unanchas', 'उनचास'],
  50: ['pachaas', 'pachas', 'पचास'],
  51: ['ikyaavan', 'ikyavan', 'ikkyavan', 'इक्यावन'],
  52: ['baavan', 'bavan', 'बावन'],
  53: ['tirpan', 'tirepan', 'tirapan', 'तिरपन'],
  54: ['chauvan', 'chauwan', 'chowan', 'चौवन'],
  55: ['pachpan', 'पचपन'],
  56: ['chhappan', 'chappan', 'छप्पन'],
  57: ['sattaavan', 'sattavan', 'सत्तावन'],
  58: ['atthaavan', 'athavan', 'atthavan', 'अट्ठावन'],
  59: ['unsath', 'unsaath', 'उनसठ'],
  60: ['saath', 'sath', 'साठ'],
};

const EN_UNITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

// Fraction idiom. Prefixes modify the number that follows.
const PREFIX_FRACTIONS = [
  { words: ['sava', 'sawa', 'savaa', 'sawaa', 'सवा'], delta: 0.25 },
  { words: ['paune', 'pone', 'paone', 'पौने'], delta: -0.25 },
  { words: ['saadhe', 'sadhe', 'saade', 'sade', 'sarhe', 'साढे', 'साड़े', 'साडे'], delta: 0.5 },
];
// Standalone values ("dedh" = 1.5).
const STANDALONE = [
  { words: ['dedh', 'derh', 'deedh', 'डेढ'], value: 1.5 },
  { words: ['dhaai', 'dhai', 'dhaee', 'adhai', 'arhai', 'ढाई', 'धाई', 'अढ़ाई'], value: 2.5 },
];
// Suffix amounts after "aur"/"and" ("battis aur aadha" = 32.5).
const SUFFIX_AMOUNTS = [
  { words: ['aadha', 'adha', 'aadhi', 'adhi', 'half', 'आधा', 'आधी'], value: 0.5 },
  { words: ['paav', 'pav', 'pao', 'quarter', 'पाव'], value: 0.25 },
  { words: ['pauna', 'paun', 'पौना', 'पौन'], value: 0.75 },
];
const CONNECTORS = ['aur', 'or', 'and', 'और', 'एंड', '&'];
const ARTICLES = ['a', 'an', 'ek', 'एक'];
const POINT_WORDS = ['point', 'dashamlav', 'पॉइंट', 'प्वाइंट', 'दशमलव'];
const INCH_WORDS = ['inch', 'inches', 'in', 'इंच', 'inchi', 'inch.'];
const CM_WORDS = ['cm', 'cms', 'centimeter', 'centimeters', 'centimetre', 'centimetres', 'सेंटीमीटर', 'सेमी'];

// ---------- normalisation ----------

const DEVANAGARI_DIGITS = '०१२३४५६७८९';
const UNICODE_FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75 };

export function isLatin(word) {
  return /^[a-z0-9.&'-]+$/.test(word);
}

// Normalise free text from speech recognition, Wispr Flow or typing.
export function normalizeText(text) {
  let s = String(text || '').normalize('NFC').toLowerCase();
  s = s.replace(/़/g, '');           // nukta: ड़ -> ड, ढ़ -> ढ
  s = s.replace(/ँ/g, 'ं');     // chandrabindu -> anusvara
  s = s.replace(/[‌‍]/g, '');   // zero-width joiners
  s = s.replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)));
  // "32½" -> "32.5", standalone "½" -> "0.5"
  s = s.replace(/(\d+)\s*([½¼¾])/g, (_, n, f) => String(Number(n) + UNICODE_FRACTIONS[f]));
  s = s.replace(/[½¼¾]/g, (f) => ` ${UNICODE_FRACTIONS[f]} `);
  // "32 1/2", "32 and 1/2" (how Wispr Flow often writes it) -> "32.5"
  s = s.replace(/(\d+)\s+(?:and\s+|aur\s+|और\s+)?(1\/2|1\/4|3\/4)(?!\d)/g, (_, n, f) => String(Number(n) + { '1/2': 0.5, '1/4': 0.25, '3/4': 0.75 }[f]));
  // keep decimals like 32.5, drop other punctuation
  s = s.replace(/(\d),(\d)/g, '$1.$2');
  s = s.replace(/(?<!\d)\.|\.(?!\d)/g, ' ');
  s = s.replace(/[,;:!?।॥"“”()[\]{}]/g, ' ');
  s = s.replace(/(^|\s)[-–—•*]+(?=\s|$)/g, ' '); // list bullets and dashes (Wispr Flow writes lists)
  s = s.replace(/(\p{L})-(\p{L})/gu, '$1 $2');
  s = s.replace(/(\d)([a-zऀ-ॿ])/g, '$1 $2'); // "36inch" -> "36 inch"
  s = s.replace(/([a-zऀ-ॿ])(\d)/g, '$1 $2');
  return s.replace(/\s+/g, ' ').trim();
}

export function tokenize(text) {
  const n = normalizeText(text);
  return n ? n.split(' ') : [];
}

// Phonetic key for Roman/Hinglish spellings: chhattees, chattis, chhatis -> same key.
export function pkey(word) {
  if (!isLatin(word) || /[^a-z]/.test(word)) return word; // digits and symbols compare exactly
  let s = word;
  s = s.replace(/chh/g, 'ch').replace(/w/g, 'v').replace(/z/g, 'j');
  s = s.replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/aa/g, 'a');
  s = s.replace(/([bcdfghjklmnpqrstvxy])\1/g, '$1');
  return s;
}

// Phonetic key for Devanagari: speech engines often swap aspirated/unaspirated
// consonants, long/short vowels and nasal spellings (कंधा/कंथा, जांघ/जांग, ढाई/धाई,
// पंद्रह/पन्द्रह). These variants collapse to one key.
const DEVA_MAP = {
  // aspiration only; retroflex stays distinct from dental (साठ 60 must never equal सात 7)
  'ख': 'क', 'घ': 'ग', 'छ': 'च', 'झ': 'ज', 'ठ': 'ट', 'ढ': 'ड', 'थ': 'त', 'ध': 'द',
  'फ': 'प', 'भ': 'ब', 'ण': 'न', 'श': 'स', 'ष': 'स', 'व': 'ब',
  'ी': 'ि', 'ू': 'ु', 'ई': 'इ', 'ऊ': 'उ', 'ौ': 'ो', 'ै': 'े', 'ऐ': 'ए', 'औ': 'ओ',
};
export function dkey(word) {
  if (typeof word !== 'string' || isLatin(word)) return word;
  let s = word.replace(/[नमङञण]्/g, 'ं'); // न्द -> ंद
  s = s.replace(/[ंँः़्]/g, ''); // anusvara, chandrabindu, visarga, halant, nukta
  s = [...s].map((ch) => DEVA_MAP[ch] || ch).join('');
  s = s.replace(/(.)\1+/g, '$1'); // doubled letters (सव्वा -> सवा)
  return s;
}

// Compare a spoken token against a lexicon word.
export function tokenEquals(token, word) {
  if (typeof token !== 'string' || typeof word !== 'string') return false;
  const latinToken = isLatin(token);
  if (latinToken !== isLatin(word)) return false;
  return latinToken ? pkey(token) === pkey(word) : dkey(token) === dkey(word);
}

/** Phonetic key in either script (used for fuzzy field-name matching). */
export function phoneticKey(word) {
  return isLatin(word) ? pkey(word) : dkey(word);
}

/** Levenshtein distance, capped for speed. */
export function editDistance(a, b, cap = 3) {
  const A = [...a];
  const B = [...b];
  if (Math.abs(A.length - B.length) > cap) return cap + 1;
  let prev = Array.from({ length: B.length + 1 }, (_, j) => j);
  for (let i = 1; i <= A.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= B.length; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[B.length];
}

// ---------- lookup tables ----------

const numberByKey = new Map();
for (const [value, words] of Object.entries(HINDI)) {
  for (const w of words) {
    const key = isLatin(w) ? `r:${pkey(w)}` : `d:${dkey(normalizeText(w))}`;
    numberByKey.set(key, Number(value));
  }
}
EN_UNITS.forEach((w, i) => numberByKey.set(`e:${w}`, i));

function keyOf(token) {
  return isLatin(token) ? `r:${pkey(token)}` : `d:${dkey(token)}`;
}

function inList(token, words) {
  return words.some((w) => tokenEquals(token, isLatin(w) ? w : normalizeText(w)));
}

export function hindiWordValue(token) {
  if (!token) return null;
  const v = numberByKey.get(keyOf(token));
  return v === undefined ? null : v;
}

function englishBaseAt(tokens, i) {
  const t = tokens[i];
  if (t === undefined) return null;
  if (t in EN_TENS) {
    const next = tokens[i + 1];
    const unit = next !== undefined ? EN_UNITS.indexOf(next) : -1;
    if (unit >= 1 && unit <= 9) return { value: EN_TENS[t] + unit, end: i + 2 };
    return { value: EN_TENS[t], end: i + 1 };
  }
  const u = EN_UNITS.indexOf(t);
  if (u >= 0) return { value: u, end: i + 1 };
  return null;
}

// Base number at position i: digits, Hindi word, or English words.
function baseAt(tokens, i) {
  const t = tokens[i];
  if (t === undefined) return null;
  if (/^\d+(\.\d+)?$/.test(t)) return { value: Number(t), end: i + 1, digits: true };
  const en = englishBaseAt(tokens, i);
  if (en) return en;
  const hv = hindiWordValue(t);
  if (hv !== null) return { value: hv, end: i + 1 };
  return null;
}

// Digits after "point": "point five" -> 0.5, "point two five" -> 0.25, "point 5" -> 0.5
function decimalAfterPoint(tokens, i) {
  let digits = '';
  let j = i;
  while (j < tokens.length && digits.length < 3) {
    const t = tokens[j];
    if (/^\d+$/.test(t)) digits += t;
    else {
      const u = EN_UNITS.indexOf(t);
      const h = hindiWordValue(t);
      if (u >= 0 && u <= 9) digits += String(u);
      else if (h !== null && h <= 9) digits += String(h);
      else break;
    }
    j += 1;
  }
  if (!digits) return null;
  return { value: Number(`0.${digits}`), end: j };
}

/**
 * Parse one spoken quantity starting at tokens[i].
 * Returns { value, unit: 'in'|'cm', start, end } or null.
 */
export function parseNumberAt(tokens, i) {
  const start = i;
  let delta = 0;
  let value = null;
  let j = i;

  const prefix = PREFIX_FRACTIONS.find((p) => inList(tokens[j], p.words));
  if (prefix) {
    const base = baseAt(tokens, j + 1);
    // "sava ..." followed by something unrecognised: never guess, ask again.
    if (!base) return null;
    delta = prefix.delta;
    value = base.value;
    j = base.end;
  } else {
    const standalone = STANDALONE.find((s) => inList(tokens[j], s.words));
    if (standalone) {
      value = standalone.value;
      j += 1;
    } else {
      const base = baseAt(tokens, j);
      if (!base) {
        const half = SUFFIX_AMOUNTS.find((s) => inList(tokens[j], s.words));
        if (half && half.value === 0.5) return { value: 0.5, unit: 'in', start, end: j + 1 };
        return null;
      }
      value = base.value;
      j = base.end;
    }
  }

  // Suffixes: "aur aadha", "and a half", "and three quarters", "point five"
  if (delta === 0) {
    let k = j;
    if (inList(tokens[k], CONNECTORS)) k += 1;
    if (k > j && inList(tokens[k], ARTICLES) && tokens[k + 1] !== undefined) k += 1;
    // "32, aadha": Wispr Flow and other engines sometimes drop the "aur" and add a comma,
    // which normalises to "32 aadha". A bare half or quarter right after a whole number
    // belongs to that number; it is never a measurement on its own.
    if (k === j && Number.isInteger(value)) {
      const bare = SUFFIX_AMOUNTS.find((s) => s.value !== 0.75 && inList(tokens[j], s.words));
      if (bare) {
        value += bare.value;
        j += 1;
      }
    }
    if (k > j) {
      if ((tokens[k] === 'three' || tokens[k] === 'teen') && /^quarters?$/.test(tokens[k + 1] || '')) {
        value += 0.75;
        j = k + 2;
      } else {
        const amount = SUFFIX_AMOUNTS.find((s) => inList(tokens[k], s.words));
        if (amount) {
          value += amount.value;
          j = k + 1;
        }
      }
    }
    if (j < tokens.length && inList(tokens[j], POINT_WORDS) && Number.isInteger(value)) {
      const dec = decimalAfterPoint(tokens, j + 1);
      if (dec) {
        value += dec.value;
        j = dec.end;
      }
    }
  }
  value += delta;

  let unit = 'in';
  if (inList(tokens[j], INCH_WORDS)) j += 1;
  else if (inList(tokens[j], CM_WORDS)) {
    unit = 'cm';
    j += 1;
  }
  return { value: Math.round(value * 1000) / 1000, unit, start, end: j };
}

// ---------- speaking numbers back ----------

const DEVANAGARI_BY_VALUE = {};
for (const [value, words] of Object.entries(HINDI)) {
  DEVANAGARI_BY_VALUE[value] = words.find((w) => !isLatin(w));
}
const ROMAN_BY_VALUE = {};
for (const [value, words] of Object.entries(HINDI)) {
  ROMAN_BY_VALUE[value] = words[0];
}

/** 32.5 -> "साढ़े बत्तीस", 40.25 -> "सवा चालीस", 21.75 -> "पौने बाईस", 1.5 -> "डेढ़" */
export function speakHindi(value, script = 'deva') {
  const table = script === 'deva' ? DEVANAGARI_BY_VALUE : ROMAN_BY_VALUE;
  const W = script === 'deva'
    ? { sava: 'सवा', paune: 'पौने', saadhe: 'साढ़े', dedh: 'डेढ़', dhaai: 'ढाई', aadha: 'आधा', pauna: 'पौना', point: 'दशमलव' }
    : { sava: 'sava', paune: 'paune', saadhe: 'saadhe', dedh: 'dedh', dhaai: 'dhaai', aadha: 'aadha', pauna: 'pauna', point: 'point' };
  const whole = Math.floor(value + 1e-9);
  const frac = Math.round((value - whole) * 100) / 100;
  const word = (n) => table[n] || String(n);
  if (frac === 0) return word(whole);
  if (frac === 0.5) {
    if (whole === 0) return W.aadha;
    if (whole === 1) return W.dedh;
    if (whole === 2) return W.dhaai;
    return `${W.saadhe} ${word(whole)}`;
  }
  if (frac === 0.25) return whole === 0 ? (script === 'deva' ? 'पाव' : 'paav') : `${W.sava} ${word(whole)}`;
  if (frac === 0.75) return whole === 0 ? W.pauna : `${W.paune} ${word(whole + 1)}`;
  return `${word(whole)} ${W.point} ${String(frac).split('.')[1]}`;
}

/** 32.5 -> "32½", 40.25 -> "40¼", 21.75 -> "21¾" */
export function formatInches(value) {
  if (value === null || value === undefined || Number.isNaN(value)) return '–';
  const whole = Math.floor(value + 1e-9);
  const frac = Math.round((value - whole) * 100) / 100;
  const glyph = { 0.25: '¼', 0.5: '½', 0.75: '¾' }[frac];
  if (frac === 0) return String(whole);
  if (glyph) return `${whole || ''}${glyph}`;
  return String(Math.round(value * 100) / 100);
}

export const LEXICON = { HINDI, PREFIX_FRACTIONS, STANDALONE, SUFFIX_AMOUNTS, CONNECTORS, INCH_WORDS, CM_WORDS };
