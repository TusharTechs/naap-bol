// Accuracy bench: measures how often a spoken measurement becomes the right number.
// Compares (1) a digits-only reading of the raw transcript, which is what an app that
// trusts the recogniser's numbers gets, with (2) the Naap Bol parser plus safety guard.
// The safety metric that matters most is "silent errors": wrong values saved without asking.
import { parseAlternatives } from './shared/parser.js';
import { checkValue } from './shared/validate.js';
import { FIELDS } from './shared/fields.js';
import { speakHindi, formatInches } from './shared/numbers.js';
import { SCRIPT, garmentFor } from './shared/bench-script.js';

const $ = (id) => document.getElementById(id);




const results = SCRIPT.map(() => ({ transcript: '', alts: [], arm: '' }));
let cursor = 0;

function digitsOnly(transcript) {
  const m = String(transcript).replace(/[०-९]/g, (d) => '०१२३४५६७८९'.indexOf(d)).match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}

function score(item, r) {
  if (!r.transcript) return null;
  const naive = digitsOnly(r.transcript);
  const parsed = parseAlternatives(r.alts.length ? r.alts : [{ transcript: r.transcript }]);
  const set = parsed.actions.find((a) => a.type === 'set');
  let outcome = 'missed';
  let value = null;
  if (set) {
    value = set.value;
    const check = checkValue({ field: set.field, garment: garmentFor(item), value, altValues: set.altValues || [], confidence: set.confidence ?? null });
    if (set.field !== item.field) outcome = 'wrong-field';
    else if (check.status === 'ok' && value === item.value) outcome = 'correct';
    else if (check.status === 'ok') outcome = 'silent-error';
    else if ((check.candidates || []).includes(item.value)) outcome = 'caught';
    else outcome = 'rejected';
  }
  return { naiveCorrect: naive === item.value, naive, outcome, value };
}

function wilson(k, n) {
  if (!n) return [0, 0];
  const z = 1.96;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}
const pct = (x) => `${Math.round(x * 100)}%`;

function render() {
  const item = SCRIPT[cursor];
  $('progress').textContent = `${cursor + 1} / ${SCRIPT.length}`;
  $('promptHi').textContent = `${FIELDS[item.field].hi} ${speakHindi(item.value)}`;
  $('promptRoman').textContent = `${FIELDS[item.field].roman} ${speakHindi(item.value, 'roman')}`;
  $('promptValue').textContent = `${FIELDS[item.field].en} = ${formatInches(item.value)}″`;
  $('heard').textContent = results[cursor].transcript || '—';

  const rows = [];
  let n = 0; let naive = 0; let correct = 0; let caught = 0; let silent = 0;
  SCRIPT.forEach((it, i) => {
    const s = score(it, results[i]);
    if (!s) return;
    n += 1;
    if (s.naiveCorrect) naive += 1;
    if (s.outcome === 'correct') correct += 1;
    if (s.outcome === 'caught') caught += 1;
    if (s.outcome === 'silent-error' || s.outcome === 'wrong-field') silent += 1;
    rows.push(`<tr><td>${it.id}</td><td>${FIELDS[it.field].en} ${formatInches(it.value)}</td><td>${escapeHtml(results[i].transcript)}</td>
      <td>${s.naive ?? '–'} ${s.naiveCorrect ? '✓' : '✗'}</td><td>${s.value !== null ? formatInches(s.value) : '–'}</td><td class="o-${s.outcome}">${s.outcome}</td><td>${results[i].arm}</td></tr>`);
  });
  $('rows').innerHTML = rows.join('');
  const [nlo, nhi] = wilson(naive, n);
  const [plo, phi] = wilson(correct + caught, n);
  const [slo, shi] = wilson(silent, n);
  $('summary').innerHTML = n ? `
    <p><b>${n}</b> phrases scored.</p>
    <ul>
      <li>Digits-only transcript correct: <b>${pct(naive / n)}</b> (95% CI ${pct(nlo)}–${pct(nhi)})</li>
      <li>Naap Bol correct first time: <b>${pct(correct / n)}</b>; correct after one confirmation: <b>${pct((correct + caught) / n)}</b> (95% CI ${pct(plo)}–${pct(phi)})</li>
      <li>Silent errors (wrong value saved without asking): <b>${silent}</b> = ${pct(silent / n)} (95% CI ${pct(slo)}–${pct(shi)})</li>
    </ul>` : '<p class="muted">No phrases recorded yet.</p>';
}

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }

function store(transcript, alts, arm) {
  results[cursor] = { transcript, alts, arm };
  if (cursor < SCRIPT.length - 1) cursor += 1;
  render();
}

// ---- live browser speech ----
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
function recordBrowser() {
  if (!Recognition) { alert('No browser speech recognition here. Use Chrome, or paste transcripts.'); return; }
  const r = new Recognition();
  r.lang = $('lang').value;
  r.maxAlternatives = 5;
  r.interimResults = false;
  r.onresult = (e) => {
    const res = e.results[0];
    const alts = [];
    for (let k = 0; k < res.length; k += 1) alts.push({ transcript: res[k].transcript, confidence: res[k].confidence });
    store(alts[0].transcript, alts, `browser ${r.lang}`);
  };
  r.onerror = (e) => { $('status').textContent = `Speech error: ${e.error}`; };
  r.onend = () => { $('recBrowser').disabled = false; };
  $('recBrowser').disabled = true;
  $('status').textContent = 'Listening…';
  r.start();
}

// ---- Sarvam (only when the server has a key) ----
async function recordSarvam() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const rec = new MediaRecorder(stream);
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
    const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
    $('status').textContent = 'Sarvam: transcribing…';
    const res = await fetch('api/transcribe', { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob });
    const data = await res.json();
    if (!res.ok) { $('status').textContent = `Sarvam: ${data.error}`; return; }
    $('status').textContent = '';
    store(data.transcript, [], 'sarvam');
  };
  rec.start();
  $('status').textContent = 'Recording 3 seconds…';
  setTimeout(() => rec.stop(), 3000);
}

// ---- typed / Wispr Flow / keyboard dictation ----
function savePasted() {
  const t = $('paste').value.trim();
  if (!t) return;
  store(t, [], $('pasteArm').value);
  $('paste').value = '';
  $('paste').focus();
}

function exportCsv() {
  const head = ['id', 'field', 'expected', 'arm', 'transcript', 'digits_only', 'digits_only_correct', 'naap_bol_value', 'outcome'];
  const lines = [head];
  SCRIPT.forEach((it, i) => {
    const s = score(it, results[i]);
    if (!s) return;
    lines.push([it.id, it.field, it.value, results[i].arm, results[i].transcript, s.naive ?? '', s.naiveCorrect, s.value ?? '', s.outcome]);
  });
  const csv = lines.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = `bench-results-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.csv`;
  a.click();
}

$('recBrowser').addEventListener('click', recordBrowser);
$('recSarvam').addEventListener('click', recordSarvam);
$('savePaste').addEventListener('click', savePasted);
$('paste').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); savePasted(); } });
$('prev').addEventListener('click', () => { cursor = Math.max(0, cursor - 1); render(); });
$('next').addEventListener('click', () => { cursor = Math.min(SCRIPT.length - 1, cursor + 1); render(); });
$('export').addEventListener('click', exportCsv);

fetch('api/config').then((r) => r.json()).then((cfg) => {
  $('recSarvam').disabled = cfg.sarvam !== 'ready';
  $('recSarvam').title = cfg.sarvam === 'ready' ? '' : 'Sarvam key not set';
}).catch(() => { $('recSarvam').disabled = true; });
render();
