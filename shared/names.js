// Customer names arrive in two scripts: Hindi speech recognition writes "मीना",
// typing or English recognition writes "Meena". A small Devanagari-to-Latin
// transliteration plus the phonetic key makes both the same customer.
import { pkey } from './numbers.js';

const CONSONANTS = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'f', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh',
  'ष': 'sh', 'स': 's', 'ह': 'h', 'ळ': 'l',
};
const VOWELS = { 'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au' };
const MATRAS = { 'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au' };
const NUKTA = '़';
const HALANT = '्';

/** "मीना" -> "meenaa", "सुनीता" -> "suneetaa", "काव्या" -> "kaavyaa" */
export function transliterate(text) {
  const chars = [...String(text || '').normalize('NFC')];
  let out = '';
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    if (CONSONANTS[ch]) {
      let base = CONSONANTS[ch];
      let j = i + 1;
      if (chars[j] === NUKTA) {
        base = { 'ड': 'r', 'ढ': 'rh', 'क': 'q', 'ज': 'z', 'फ': 'f', 'ग': 'g', 'ख': 'kh' }[ch] || base;
        j += 1;
      }
      const next = chars[j];
      if (MATRAS[next]) { out += base + MATRAS[next]; i = j; } else if (next === HALANT) { out += base; i = j; } else {
        // inherent "a", dropped at the end of a word (राम -> ram)
        const endOfWord = next === undefined || /[\s.,]/.test(next);
        out += endOfWord ? base : `${base}a`;
        i = j - 1;
      }
    } else if (VOWELS[ch]) out += VOWELS[ch];
    else if (ch === 'ं' || ch === 'ँ') out += 'n';
    else if (ch === 'ः') out += 'h';
    else if (ch !== NUKTA && ch !== HALANT) out += ch;
  }
  return out;
}

/** Script-independent key for a name. */
export function nameKey(name) {
  return String(name || '').toLowerCase().trim().split(/\s+/).filter(Boolean)
    .map((w) => pkey(transliterate(w).replace(/[^a-z]/g, '')))
    .join(' ');
}

export function sameName(a, b) {
  const ka = nameKey(a);
  const kb = nameKey(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  // "Meena" matches "Meena Sharma" (first name only)
  return ka.split(' ')[0] === kb.split(' ')[0] && (ka.split(' ').length === 1 || kb.split(' ').length === 1);
}
