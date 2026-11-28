// Turns one spoken (or dictated) utterance into tailor actions.
// Deterministic by design: no AI guesses numbers, so every value is explainable
// and testable. Example:
//   "seena chhattis, kamar battis aur aadha, baju paune baais"
//   -> set chest 36, set waist 32.5, set sleeve_length 21.75

import {
  tokenize, tokenEquals, normalizeText, parseNumberAt, isLatin, phoneticKey, editDistance, hindiWordValue,
} from './numbers.js';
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

// Field names as speech engines actually spell them: "कंथा" for कंधा, "सी ना" for सीना,
// "आर महुल" for आर्महोल. Only single-word field names, only when the word is not a
// number, a command or a filler, and at most one phonetic edit away. Numbers are never
// fuzzy-matched: a misheard number must be confirmed, not guessed.
const SINGLE_FIELD_KEYS = ENTRIES
  .filter((e) => e.kind === 'field' && e.tokens.length === 1)
  .map((e) => ({ key: e.key, pk: phoneticKey(e.tokens[0]), latin: isLatin(e.tokens[0]) }))
  .filter((e) => [...e.pk].length >= 3);

function fuzzyFieldAt(tokens, i) {
  const t = tokens[i];
  if (!t || /\d/.test(t) || hindiWordValue(t) !== null || isFiller(t)) return null;
  // One edit allowed for a single word of 3+ letters; a word split in two must rejoin
  // exactly, unless it is long (6+ letters), so short fragments never invent a field.
  const tries = [{ text: t, end: i + 1, minLenForEdit: 3 }];
  const next = tokens[i + 1];
  if (next && !/\d/.test(next) && hindiWordValue(next) === null && isLatin(next) === isLatin(t)) {
    tries.push({ text: t + next, end: i + 2, minLenForEdit: 6 }); // "सी ना" -> "सीना"
  }
  for (const attempt of tries) {
    const pk = phoneticKey(attempt.text);
    const len = [...pk].length;
    if (len < 3) continue;
    const allowed = len >= attempt.minLenForEdit ? 1 : 0;
    for (const f of SINGLE_FIELD_KEYS) {
      if (f.latin !== isLatin(attempt.text)) continue;
      if (editDistance(pk, f.pk, 1) > allowed) continue;
      // Only trust a near-match when a measurement follows it: "कंथा 14" is the
      // shoulder, but "Meena kholo" is a customer, not "seena".
      if (!parseNumberAt(tokens, skipFillers(tokens, attempt.end))) continue;
      return { kind: 'field', key: f.key, start: i, end: attempt.end, fuzzy: true };
    }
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
  const spans = []; // spans[k] = [startToken, endToken) behind actions[k], for the live display
  const unparsedIdx = [];
  let i = 0;
  let lastEnd = 0; // end of the previous action: words after it may be a customer name
  const add = (action, start, end) => {
    actions.push(action);
    spans.push([start, end]);
    lastEnd = end;
  };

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
      add({ type: 'newCustomer', name: nameParts.join(' ') || null, garment }, nc.start, j);
      i = j;
      continue;
    }

    const recall = matchAt(tokens, i, ['command'], ['recall']);
    if (recall) {
      add({ type: 'recall' }, recall.start, recall.end);
      i = recall.end;
      continue;
    }

    // Field, optionally followed by fillers and a value: "kamar nahi, saadhe teentees"
    const field = matchAt(tokens, i, ['field'])
      || (!matchAt(tokens, i, ['command', 'day', 'garment']) && fuzzyFieldAt(tokens, i));
    if (field) {
      let j = skipFillers(tokens, field.end);
      const undo = matchAt(tokens, j, ['command'], ['undo']);
      if (undo) {
        add({ type: 'clear', field: field.key }, field.start, undo.end);
        i = undo.end;
        continue;
      }
      const num = parseNumberAt(tokens, j);
      if (num) {
        add({
          type: 'set',
          field: field.key,
          value: toInches(num),
          unit: num.unit,
          spoken: tokens.slice(field.start, num.end).join(' '),
          ...(field.fuzzy ? { fuzzyField: true } : {}),
        }, field.start, num.end);
        i = num.end;
      } else {
        add({ type: 'select', field: field.key }, field.start, field.end);
        i = j;
      }
      continue;
    }

    const cmd = matchAt(tokens, i, ['command'], ['undo', 'save', 'send', 'delivery', 'open', 'yes', 'no']);
    if (cmd) {
      if (cmd.key === 'open') {
        // "Meena kholo" / "मीना का नाप" (name before) or "open Meena" (name after)
        let from = lastEnd;
        let to = cmd.start;
        let end = cmd.end;
        let name = tokens.slice(from, to).filter((t) => !isFiller(t));
        if (!name.length) {
          let j = cmd.end;
          while (j < tokens.length && !matchAt(tokens, j, ['field', 'command'])) j += 1;
          from = cmd.end;
          to = j;
          end = j;
          name = tokens.slice(from, to).filter((t) => !isFiller(t));
        }
        if (name.length) {
          for (let k = unparsedIdx.length - 1; k >= 0; k -= 1) if (unparsedIdx[k] >= from && unparsedIdx[k] < to) unparsedIdx.splice(k, 1);
          add({ type: 'openCustomer', name: name.map(titleCase).join(' ') }, Math.min(from, cmd.start), end);
          i = end;
          continue;
        }
        i = cmd.end;
        continue;
      }
      if (cmd.key === 'delivery') {
        const j = skipFillers(tokens, cmd.end);
        const day = matchAt(tokens, j, ['day']);
        add({ type: 'delivery', day: day ? day.key : null }, cmd.start, day ? day.end : cmd.end);
        i = day ? day.end : j;
      } else {
        add({ type: cmd.key }, cmd.start, cmd.end);
        i = cmd.end;
      }
      continue;
    }

    // Bare day ("shukravar") counts as a delivery day.
    const day = matchAt(tokens, i, ['day']);
    if (day && day.key !== 'Tomorrow') {
      add({ type: 'delivery', day: day.key }, day.start, day.end);
      i = day.end;
      continue;
    }

    // Bare value: answers "chhabbis ya chhattis?" or fills the selected field.
    const num = parseNumberAt(tokens, i);
    if (num) {
      add({ type: 'value', value: toInches(num), unit: num.unit }, num.start, num.end);
      i = num.end;
      continue;
    }

    if (!isFiller(tokens[i])) unparsedIdx.push(i);
    i += 1;
  }
  return { actions, spans, unparsed: unparsedIdx.map((k) => tokens[k]), tokens };
}

/**
 * Parse the best transcript and attach what the other recogniser alternatives
 * heard for the same field. This is how "chhabbis ya chhattis?" is triggered:
 * only when the recogniser itself was torn between the two.
 * @param {{transcript: string, confidence?: number}[]} alternatives
 */
export function parseAlternatives(alternatives) {
  const alts = (alternatives || []).filter((a) => a && a.transcript);
  if (alts.length === 0) return { actions: [], spans: [], unparsed: [], tokens: [] };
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
