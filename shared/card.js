// Naap Card: a customer's measurements as a small, portable code (QR or link).
// The customer owns her naap: any tailor using Naap Bol can scan it and import it.
// Format: base64url(JSON {v:1, n:name, g:garment, m:{field:inches}, d:YYYY-MM-DD}).
// Only known fields with plausible inch values are accepted on import.
import { FIELDS, GARMENTS } from './fields.js';

const VERSION = 1;

function toBase64Url(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encodeCard({ name, garment, values, date }) {
  const m = {};
  for (const [f, v] of Object.entries(values || {})) {
    if (FIELDS[f] && typeof v === 'number') m[f] = Math.round(v * 100) / 100;
  }
  const d = (date ? new Date(date) : new Date()).toISOString().slice(0, 10);
  return toBase64Url(JSON.stringify({ v: VERSION, n: String(name || '').slice(0, 60), g: garment, m, d }));
}

/** @returns {{ name, garment, values, date }} or throws */
export function decodeCard(code) {
  const raw = String(code || '').trim().replace(/^.*#card=/, '');
  let data;
  try {
    data = JSON.parse(fromBase64Url(raw));
  } catch {
    throw new Error('This is not a Naap Card');
  }
  if (!data || data.v !== VERSION || typeof data.m !== 'object') throw new Error('Unsupported Naap Card');
  const garment = GARMENTS[data.g] ? data.g : 'blouse';
  const values = {};
  for (const [f, v] of Object.entries(data.m)) {
    if (FIELDS[f] && typeof v === 'number' && v > 0 && v < 80) values[f] = v;
  }
  if (!Object.keys(values).length) throw new Error('Naap Card has no measurements');
  return { name: String(data.n || '').slice(0, 60) || 'Customer', garment, values, date: data.d || null };
}

export function cardUrl(origin, card) {
  return `${String(origin).replace(/\/+$/, '')}/#card=${encodeCard(card)}`;
}
