// Safety checks between "heard" and "saved": plausible ranges, the confusable-number
// guard, and the change-since-last-visit check. One wrong number means wrongly cut
// cloth, so the app asks instead of guessing whenever the evidence is split.

import { boundsFor, CONFUSABLE_PAIRS } from './fields.js';

const LOW_CONFIDENCE = 0.55;
const DELTA_LIMIT = 3; // inches

export function inBounds(field, garment, value) {
  const [lo, hi] = boundsFor(field, garment);
  return value >= lo && value <= hi;
}

/** 26 -> 36, 36.5 -> 26.5 (keeps the fraction). null if not a confusable number. */
export function confusablePartner(value) {
  const whole = Math.floor(value + 1e-9);
  const frac = Math.round((value - whole) * 100) / 100;
  for (const [a, b] of CONFUSABLE_PAIRS) {
    if (whole === a) return b + frac;
    if (whole === b) return a + frac;
  }
  return null;
}

/**
 * Decide what to do with a heard value.
 * @returns {{ status: 'ok'|'ask'|'suggest'|'out'|'confirm-change', value: number,
 *             candidates?: number[], reason?: string }}
 *   ok             save it
 *   ask            ask the tailor to choose between candidates ("chhabbis ya chhattis?")
 *   suggest        the heard value is impossible but its confusable twin fits: confirm the twin
 *   out            outside the plausible range: ask her to repeat or use the keypad
 *   confirm-change changed by more than 3 inches since last visit: confirm
 */
export function checkValue({ field, garment, value, previous = null, altValues = [], confidence = null }) {
  const partner = confusablePartner(value);
  const valueOk = inBounds(field, garment, value);
  const partnerOk = partner !== null && inBounds(field, garment, partner);

  if (!valueOk) {
    if (partnerOk) return { status: 'suggest', value, candidates: [partner, value], reason: 'range' };
    return { status: 'out', value, reason: 'range' };
  }

  if (partnerOk) {
    const recogniserTorn = altValues.includes(partner);
    const lowConfidence = confidence !== null && confidence < LOW_CONFIDENCE;
    const partnerMatchesHistory = previous !== null
      && Math.abs(partner - previous) <= 2 && Math.abs(value - previous) > DELTA_LIMIT;
    if (recogniserTorn || lowConfidence || partnerMatchesHistory) {
      return {
        status: 'ask',
        value,
        candidates: [value, partner].sort((a, b) => a - b),
        reason: partnerMatchesHistory ? 'history' : recogniserTorn ? 'alternatives' : 'confidence',
      };
    }
  }

  if (previous !== null && Math.abs(value - previous) > DELTA_LIMIT) {
    return { status: 'confirm-change', value, previous, reason: 'history' };
  }
  return { status: 'ok', value };
}
