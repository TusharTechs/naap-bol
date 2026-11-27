// Turns one spoken (or dictated) utterance into tailor actions.
// Deterministic by design: no AI guesses numbers, so every value is explainable
// and testable. Example:
//   "seena chhattis, kamar battis aur aadha, baju paune baais"
//   -> set chest 36, set waist 32.5, set sleeve_length 21.75

import { tokenize, tokenEquals, normalizeText, parseNumberAt, isLatin } from './numbers.js';
import { FIELDS, GARMENTS, COMMANDS, DAYS, FILLERS } from './fields.js';

const CM_PER_INCH = 2.54;

function phraseTokens(phrase) {
  return tokenize(phrase);
}

function buildEntries() {
  const entries = [];
  const add = (kind, key, phrases) => {
    for (const p of phrases) entries.push({ kind, key, tokens: phraseTokens(p) });
  };
  for (const [key, f] of Object.entries(FIELDS)) add('field', key, f.aliases);
  for (const [key, g] of Object.entries(GARMENTS)) add('garment', key, g.aliases);
  for (const [key, words] of Object.entries(COMMANDS)) add('command', key, words);
  for (const [key, words] of Object.entries(DAYS)) add('day', key, words);
  // Longest phrases first so "gala peeche" beats "gala" and "salwar lambai" beats "lambai".
  entries.sort((a, b) => b.tokens.length - a.tokens.length);
  return entries;
}

const ENTRIES = buildEntries();
const FILLER_TOKENS = FILLERS.map((w) => normalizeText(w));

function matchAt(tokens, i, kinds, keys) {
  for (const e of ENTRIES) {
    if (!kinds.includes(e.kind)) continue;
    if (keys && !keys.includes(e.key)) continue;
    if (i + e.tokens.length > tokens.length) continue;
    let ok = true;
    for (let k = 0; k < e.tokens.length; k += 1) {
      if (!tokenEquals(tokens[i + k], e.tokens[k])) {
        ok = false;
        break;
      }
    }
    if (ok) return { kind: e.kind, key: e.key, start: i, end: i + e.tokens.length };
  }
  return null;
}

function isFiller(token) {
  return FILLER_TOKENS.some((f) => tokenEquals(token, f));
}

function skipFillers(tokens, j) {
  while (j < tokens.length && isFiller(tokens[j])) j += 1;
  return j;
}

function toInches(num) {
  if (num.unit === 'cm') return Math.round((num.value / CM_PER_INCH) * 4) / 4;
  return num.value;
}

function titleCase(word) {
  return isLatin(word) ? word.charAt(0).toUpperCase() + word.slice(1) : word;
}

/**
 * Parse one utterance.
 * @returns {{ actions: object[], unparsed: string[], tokens: string[] }}
 */
export function parseUtterance(text) {
  const tokens = tokenize(text);
  const actions = [];
  const unparsed = [];
  let i = 0;

  while (i < tokens.length) {
    // New customer: "naya customer Meena blouse"
    const nc = matchAt(tokens, i, ['command'], ['newCustomer']);
    if (nc) {
      let j = nc.end;
      const nameParts = [];
      let garment = null;
      while (j < tokens.length) {
        const g = matchAt(tokens, j, ['garment']);
        if (g) {
          garment = g.key;
          j = g.end;
          break;
        }
        if (matchAt(tokens, j, ['field', 'command'])) break;
        if (!isFiller(tokens[j])) nameParts.push(titleCase(tokens[j]));
        j += 1;
      }
      actions.push({ type: 'newCustomer', name: nameParts.join(' ') || null, garment });
      i = j;
      continue;
    }

    const recall = matchAt(tokens, i, ['command'], ['recall']);
    if (recall) {
      actions.push({ type: 'recall' });
      i = recall.end;
      continue;
    }

    // Field, optionally followed by fillers and a value: "kamar nahi, saadhe teentees"
    const field = matchAt(tokens, i, ['field']);
    if (field) {
      let j = skipFillers(tokens, field.end);
      const undo = matchAt(tokens, j, ['command'], ['undo']);
      if (undo) {
        actions.push({ type: 'clear', field: field.key });
        i = undo.end;
        continue;
      }
      const num = parseNumberAt(tokens, j);
      if (num) {
        actions.push({
          type: 'set',
          field: field.key,
          value: toInches(num),
          unit: num.unit,
          spoken: tokens.slice(field.start, num.end).join(' '),
        });
        i = num.end;
      } else {
        actions.push({ type: 'select', field: field.key });
        i = j;
      }
      continue;
    }

    const cmd = matchAt(tokens, i, ['command'], ['undo', 'save', 'send', 'delivery', 'yes', 'no']);
    if (cmd) {
      if (cmd.key === 'delivery') {
        const j = skipFillers(tokens, cmd.end);
        const day = matchAt(tokens, j, ['day']);
        actions.push({ type: 'delivery', day: day ? day.key : null });
        i = day ? day.end : j;
      } else {
        actions.push({ type: cmd.key });
        i = cmd.end;
      }
      continue;
    }

    // Bare day ("shukravar") counts as a delivery day.
    const day = matchAt(tokens, i, ['day']);
    if (day && day.key !== 'Tomorrow') {
      actions.push({ type: 'delivery', day: day.key });
      i = day.end;
      continue;
    }

    // Bare value: answers "chhabbis ya chhattis?" or fills the selected field.
    const num = parseNumberAt(tokens, i);
    if (num) {
      actions.push({ type: 'value', value: toInches(num), unit: num.unit });
      i = num.end;
      continue;
    }

    if (!isFiller(tokens[i])) unparsed.push(tokens[i]);
    i += 1;
  }
  return { actions, unparsed, tokens };
}

/**
 * Parse the best transcript and attach what the other recogniser alternatives
 * heard for the same field. This is how "chhabbis ya chhattis?" is triggered:
 * only when the recogniser itself was torn between the two.
 * @param {{transcript: string, confidence?: number}[]} alternatives
 */
export function parseAlternatives(alternatives) {
  const alts = (alternatives || []).filter((a) => a && a.transcript);
  if (alts.length === 0) return { actions: [], unparsed: [], tokens: [] };
  const primary = parseUtterance(alts[0].transcript);
  const others = alts.slice(1).map((a) => parseUtterance(a.transcript));
  for (const action of primary.actions) {
    if (action.type !== 'set' && action.type !== 'value') continue;
    const heard = new Set();
    for (const o of others) {
      for (const a of o.actions) {
        if (a.type !== action.type) continue;
        if (action.type === 'set' && a.field !== action.field) continue;
        if (a.value !== action.value) heard.add(a.value);
      }
    }
    action.altValues = [...heard];
    action.confidence = typeof alts[0].confidence === 'number' ? alts[0].confidence : null;
  }
  return primary;
}
