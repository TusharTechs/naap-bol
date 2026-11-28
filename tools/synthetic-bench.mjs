#!/usr/bin/env node
// Synthetic pipeline check (NOT a user study).
// Speaks every benchmark phrase with the macOS Hindi voice "Lekha", optionally mixes in
// pink noise, sends the clip to a running Naap Bol server's /api/transcribe (Sarvam), and
// scores the transcript two ways: digits-only vs the Naap Bol parser + safety guard.
//
// Requirements: macOS (say, afconvert), ffmpeg for --noise, and a server started with
// SARVAM_API_KEY set. Usage:
//   node tools/synthetic-bench.mjs [--url http://localhost:3000] [--noise] [--out results.csv]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseAlternatives } from '../shared/parser.js';
import { checkValue } from '../shared/validate.js';
import { FIELDS } from '../shared/fields.js';
import { speakHindi } from '../shared/numbers.js';
import { SCRIPT, garmentFor } from '../shared/bench-script.js';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const URL_BASE = opt('--url', 'http://localhost:3000');
const NOISE = args.includes('--noise');
const OUT = opt('--out', null);
const dir = mkdtempSync(join(tmpdir(), 'naapbol-bench-'));

function digitsOnly(transcript) {
  const m = transcript.replace(/[०-९]/g, (d) => '०१२३४५६७८९'.indexOf(d)).match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}

const totals = { n: 0, digits: 0, correct: 0, caught: 0, silent: 0, asked: 0 };
const rows = [['id', 'field', 'expected', 'spoken', 'transcript', 'digits_only', 'naap_bol', 'outcome']];

for (const item of SCRIPT) {
  const spoken = `${FIELDS[item.field].hi} ${speakHindi(item.value)}`;
  const base = join(dir, `p${item.id}`);
  execFileSync('say', ['-v', 'Lekha', '-o', `${base}.aiff`, spoken]);
  execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', `${base}.aiff`, `${base}.wav`]);
  let wav = `${base}.wav`;
  if (NOISE) {
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', wav, '-f', 'lavfi',
      '-i', 'anoisesrc=color=pink:amplitude=0.08:sample_rate=16000',
      '-filter_complex', '[0][1]amix=inputs=2:duration=first:weights=1 1', '-ac', '1', '-ar', '16000', `${base}-noise.wav`]);
    wav = `${base}-noise.wav`;
  }
  const res = await fetch(`${URL_BASE}/api/transcribe`, {
    method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: readFileSync(wav),
  });
  const data = await res.json();
  if (!res.ok) {
    console.error(`Server said: ${data.error}. Start it with SARVAM_API_KEY set.`);
    process.exit(1);
  }
  const transcript = data.transcript || '';
  const digits = digitsOnly(transcript);
  const set = parseAlternatives([{ transcript }]).actions.find((a) => a.type === 'set');
  let outcome = 'missed';
  if (set) {
    const check = checkValue({ field: set.field, garment: garmentFor(item), value: set.value });
    if (set.field !== item.field) outcome = 'wrong-field';
    else if (check.status === 'ok' && set.value === item.value) outcome = 'correct';
    else if (check.status === 'ok') outcome = 'silent-error';
    else if ((check.candidates || []).includes(item.value)) outcome = 'caught';
    else outcome = 'rejected';
  }
  totals.n += 1;
  if (digits === item.value) totals.digits += 1;
  if (outcome === 'correct') totals.correct += 1;
  else if (outcome === 'caught') totals.caught += 1;
  else if (outcome === 'silent-error' || outcome === 'wrong-field') totals.silent += 1;
  else totals.asked += 1;
  rows.push([item.id, item.field, item.value, spoken, transcript, digits ?? '', set ? set.value : '', outcome]);
  console.log(`${item.id}\t${item.field}=${item.value}\t"${transcript}"\t${outcome}`);
}

console.log(`\nSynthetic voice (macOS Lekha), ${NOISE ? 'with pink noise' : 'clean'}; ${totals.n} phrases`);
console.log(`Digits-only correct: ${totals.digits}/${totals.n}`);
console.log(`Naap Bol correct: ${totals.correct}/${totals.n} (+${totals.caught} after one confirmation)`);
console.log(`Silent errors: ${totals.silent}/${totals.n}; asked to repeat: ${totals.asked}/${totals.n}`);
if (OUT) {
  writeFileSync(OUT, rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n'));
  console.log(`Wrote ${OUT}`);
}
