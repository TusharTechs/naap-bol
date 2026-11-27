// Naap Bol app: the tailor speaks, the measurement book fills itself.
import { parseAlternatives, parseUtterance } from '/shared/parser.js';
import { checkValue } from '/shared/validate.js';
import { FIELDS, GARMENTS } from '/shared/fields.js';
import { speakHindi, formatInches } from '/shared/numbers.js';

const $ = (id) => document.getElementById(id);
const STORE_KEY = 'naapbol.v1';

// ---------------- storage ----------------
function loadStore() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* private mode or blocked storage: start empty */ }
  return { consent: false, customers: [], settings: { lang: 'hi-IN', echo: true, beep: true, engine: 'browser' } };
}
let store = loadStore();
function persist() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch { /* ignore */ }
}
const uid = () => Math.random().toString(36).slice(2, 10);

// ---------------- session state ----------------
const state = {
  customerId: null,
  draft: null,          // { garment, values: {field: {value, status, source}}, delivery }
  history: [],          // undo stack: { field, before }
  selectedField: null,
  pending: null,        // open question: { kind: 'choose'|'confirm-change'|'review', ... }
  listening: false,
  handsFree: 0,
  taps: 0,
  startedAt: null,
  sarvam: 'key not set',
};

const customer = () => store.customers.find((c) => c.id === state.customerId) || null;
const lastSet = (c) => (c && c.sets.length ? c.sets[c.sets.length - 1] : null);

// ---------------- voice out: echo + beep ----------------
let audioCtx = null;
function beep(freq = 880, ms = 90) {
  if (!store.settings.beep) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.value = freq;
    gain.gain.value = 0.08;
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + ms / 1000);
  } catch { /* audio not available */ }
}

function pickVoice(lang) {
  const voices = window.speechSynthesis ? speechSynthesis.getVoices() : [];
  return voices.find((v) => v.lang === lang) || voices.find((v) => v.lang && v.lang.startsWith(lang.slice(0, 2))) || null;
}

// Speak Hindi when a Hindi voice exists; otherwise speak the English fallback.
function say(hindi, english) {
  setFeedback(english ? `${hindi} · ${english}` : hindi);
  if (!store.settings.echo || !window.speechSynthesis) return Promise.resolve();
  return new Promise((resolve) => {
    const hiVoice = pickVoice('hi-IN');
    const u = new SpeechSynthesisUtterance(hiVoice || !english ? hindi : english);
    u.voice = hiVoice || pickVoice('en-IN');
    u.lang = hiVoice ? 'hi-IN' : 'en-IN';
    u.rate = 1.05;
    pauseRecognition();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resumeRecognition();
      resolve();
    };
    u.onend = finish;
    u.onerror = finish;
    // Some browsers never fire onend; never let the echo block the next value.
    setTimeout(finish, 1200 + u.text.length * 90);
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  });
}

const fieldHi = (f) => FIELDS[f].hi;
const echoText = (f, v) => [`${fieldHi(f)}, ${speakHindi(v)}`, `${FIELDS[f].en} ${formatInches(v)}`];

// ---------------- speech in: browser recognition ----------------
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognizer = null;
let paused = false;

function buildRecognizer() {
  if (!Recognition) return null;
  const r = new Recognition();
  r.lang = store.settings.lang || 'hi-IN';
  r.continuous = true;
  r.interimResults = true;
  r.maxAlternatives = 5;
  r.onresult = (event) => {
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      if (!result.isFinal) {
        $('transcript').textContent = `${result[0].transcript}…`;
        continue;
      }
      const alts = [];
      for (let k = 0; k < result.length; k += 1) alts.push({ transcript: result[k].transcript, confidence: result[k].confidence });
      handleSpeech(alts, 'voice');
    }
  };
  r.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      setFeedback('Microphone blocked. Allow mic access, or use Keypad / Dictate.');
      stopListening();
    } else if (e.error === 'network') {
      setFeedback('No network for speech. Use Keypad or Dictate; your data is safe on this phone.');
    }
  };
  r.onend = () => {
    // Chrome stops after silence: keep listening while the mic is on.
    if (state.listening && !paused) {
      try { r.start(); } catch { /* already started */ }
    }
  };
  return r;
}

function pauseRecognition() {
  if (!recognizer || !state.listening) return;
  paused = true;
  try { recognizer.abort(); } catch { /* ignore */ }
}
function resumeRecognition() {
  if (!recognizer || !state.listening) return;
  setTimeout(() => {
    paused = false;
    try { recognizer.start(); } catch { /* already running */ }
  }, 250);
}

// ---------------- speech in: Sarvam (optional, push-to-talk clip) ----------------
let mediaRecorder = null;
let chunks = [];
async function startSarvamClip() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true, echoCancellation: true } });
  mediaRecorder = new MediaRecorder(stream);
  chunks = [];
  mediaRecorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  mediaRecorder.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
    const blob = new Blob(chunks, { type: mediaRecorder.mimeType || 'audio/webm' });
    setFeedback('Sarvam: transcribing…');
    try {
      const res = await fetch('/api/transcribe', { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'failed');
      handleSpeech([{ transcript: data.transcript }], 'voice');
    } catch (err) {
      setFeedback(`Sarvam unavailable (${err.message}). Switched to browser speech.`);
      store.settings.engine = 'browser';
      persist();
      renderEngine();
    }
  };
  mediaRecorder.start();
}

// ---------------- mic button ----------------
async function startListening() {
  if (store.settings.engine === 'sarvam' && state.sarvam === 'ready') {
    try {
      await startSarvamClip();
      state.listening = true;
      renderMic();
      return;
    } catch {
      setFeedback('Microphone blocked. Use Keypad or Dictate.');
      return;
    }
  }
  if (!Recognition) {
    setFeedback('This browser has no speech recognition. Use Chrome, or Keypad / Dictate.');
    return;
  }
  recognizer = buildRecognizer();
  state.listening = true;
  paused = false;
  try { recognizer.start(); } catch { /* ignore */ }
  if (!state.startedAt) state.startedAt = Date.now();
  renderMic();
}

function stopListening() {
  state.listening = false;
  if (mediaRecorder && mediaRecorder.state === 'recording') mediaRecorder.stop();
  if (recognizer) {
    try { recognizer.stop(); } catch { /* ignore */ }
  }
  renderMic();
}

// ---------------- the action pipeline ----------------
function handleSpeech(alts, source) {
  const text = alts[0] ? alts[0].transcript : '';
  $('transcript').textContent = text || '—';
  const parsed = source === 'voice' ? parseAlternatives(alts) : parseUtterance(text);
  if (parsed.actions.length === 0) {
    if (text.trim()) say('समझ नहीं आया, फिर से बोलिए', 'Did not catch that, please repeat');
    return;
  }
  runActions(parsed.actions, source);
}

async function runActions(actions, source) {
  for (const action of actions) {
    // An open question takes the next answer.
    if (state.pending && await answerPending(action, source)) continue;
    switch (action.type) {
      case 'newCustomer': startCustomer(action.name, action.garment); break;
      case 'recall': recallLast(); break;
      case 'select': selectField(action.field); break;
      case 'set': await applyValue(action.field, action.value, { ...action, source }); break;
      case 'value':
        if (state.selectedField) await applyValue(state.selectedField, action.value, { ...action, source });
        else say('कौन सा नाप?', 'Which measurement?');
        break;
      case 'clear': clearField(action.field); break;
      case 'undo': undo(); break;
      case 'save': openReview(); break;
      case 'send': await sendSlip(); break;
      case 'delivery': setDelivery(action.day); break;
      default: break;
    }
  }
}

function ensureDraft() {
  if (!state.customerId) startCustomer(null, 'blouse');
  if (!state.draft) state.draft = { garment: customer().garment || 'blouse', values: {}, delivery: null };
}

function startCustomer(name, garment) {
  const cleanName = (name || '').trim();
  let c = cleanName ? store.customers.find((x) => x.name.toLowerCase() === cleanName.toLowerCase()) : null;
  if (!c) {
    c = { id: uid(), name: cleanName || `Customer ${store.customers.length + 1}`, phone: '', garment: garment || 'blouse', sets: [] };
    store.customers.unshift(c);
  }
  if (garment) c.garment = garment;
  persist();
  state.customerId = c.id;
  state.draft = { garment: c.garment, values: {}, delivery: null };
  state.history = [];
  state.selectedField = null;
  state.handsFree = 0;
  state.taps = 0;
  state.startedAt = Date.now();
  show('measure');
  say(`${c.name}, ${GARMENTS[c.garment].hi}`, `${c.name}, ${GARMENTS[c.garment].en}`);
}

function previousValue(field) {
  const prev = lastSet(customer());
  return prev && typeof prev.values[field] === 'number' ? prev.values[field] : null;
}

async function applyValue(field, value, meta = {}) {
  ensureDraft();
  const check = checkValue({
    field,
    garment: state.draft.garment,
    value,
    previous: previousValue(field),
    altValues: meta.altValues || [],
    confidence: meta.confidence ?? null,
  });
  if (check.status === 'ok') {
    commit(field, value, 'ok', meta.source);
    beep();
    const [hi, en] = echoText(field, value);
    await say(hi, en);
  } else if (check.status === 'ask' || check.status === 'suggest') {
    state.pending = { kind: 'choose', field, candidates: check.candidates, source: meta.source };
    markTile(field, 'ask');
    beep(520, 140);
    const words = check.candidates.map((v) => speakHindi(v)).join(' या ');
    openChooseSheet(field, check.candidates, check.status === 'suggest');
    await say(`${fieldHi(field)}, ${words}?`, `${FIELDS[field].en}: ${check.candidates.map(formatInches).join(' or ')}?`);
  } else if (check.status === 'out') {
    selectField(field, false);
    markTile(field, 'out', formatInches(value));
    beep(320, 200);
    await say(`${fieldHi(field)} ${speakHindi(value)} सही नहीं लगता, फिर से बोलिए`,
      `${FIELDS[field].en} ${formatInches(value)} looks wrong, please repeat`);
  } else if (check.status === 'confirm-change') {
    commit(field, value, 'changed', meta.source);
    state.pending = { kind: 'confirm-change', field, previous: check.previous };
    beep(660, 120);
    const diff = Math.abs(value - check.previous);
    const more = value > check.previous ? 'ज़्यादा' : 'कम';
    openConfirmChangeSheet(field, value, check.previous);
    await say(`${fieldHi(field)} पिछली बार से ${speakHindi(diff)} इंच ${more}। सही है?`,
      `${FIELDS[field].en} changed by ${formatInches(diff)} inches since last time. Correct?`);
  }
}

// Returns true if the action answered the open question.
async function answerPending(action, source) {
  const p = state.pending;
  if (p.kind === 'choose') {
    let chosen = null;
    if (action.type === 'value' || action.type === 'set') {
      chosen = p.candidates.find((c) => c === action.value) ?? null;
      if (chosen === null && action.type === 'set' && action.field !== p.field) return false;
      if (chosen === null) chosen = action.value;
    } else if (action.type === 'yes') {
      chosen = p.candidates[0];
    } else if (action.type === 'no' || action.type === 'undo') {
      closeSheet();
      state.pending = null;
      markTile(p.field, null);
      await say('ठीक है, फिर से बोलिए', 'Okay, please say it again');
      return true;
    } else {
      return false;
    }
    closeSheet();
    state.pending = null;
    commit(p.field, chosen, 'ok', source);
    beep();
    const [hi, en] = echoText(p.field, chosen);
    await say(hi, en);
    return true;
  }
  if (p.kind === 'confirm-change') {
    if (action.type === 'yes') {
      closeSheet();
      state.pending = null;
      markTile(p.field, 'ok');
      beep();
      await say('ठीक है', 'Okay');
      return true;
    }
    if (action.type === 'no' || action.type === 'undo') {
      closeSheet();
      state.pending = null;
      clearField(p.field, false);
      selectField(p.field, false);
      await say(`${fieldHi(p.field)} फिर से बोलिए`, `Say ${FIELDS[p.field].en} again`);
      return true;
    }
    if (action.type === 'set' || action.type === 'value') {
      closeSheet();
      state.pending = null;
      return false; // let the new value through normally
    }
    return false;
  }
  if (p.kind === 'review') {
    if (action.type === 'yes' || action.type === 'save') { saveDraft(); return true; }
    if (action.type === 'send') { saveDraft(false); await sendSlip(); return true; }
    if (action.type === 'no') { closeSheet(); state.pending = null; await say('ठीक है, बदलिए', 'Okay, make changes'); return true; }
    closeSheet();
    state.pending = null;
    return false;
  }
  return false;
}

function commit(field, value, status, source) {
  ensureDraft();
  const before = state.draft.values[field] ? { ...state.draft.values[field] } : null;
  state.history.push({ field, before });
  state.draft.values[field] = { value, status, source: source || 'voice' };
  if (source === 'voice') state.handsFree += 1;
  else state.taps += 1;
  state.selectedField = nextEmptyField(field);
  renderMeasure(field);
}

function nextEmptyField(after) {
  const order = GARMENTS[state.draft.garment].fields;
  const start = Math.max(0, order.indexOf(after) + 1);
  for (let k = 0; k < order.length; k += 1) {
    const f = order[(start + k) % order.length];
    if (!state.draft.values[f]) return f;
  }
  return null;
}

function clearField(field, speak = true) {
  if (!state.draft || !state.draft.values[field]) return;
  state.history.push({ field, before: { ...state.draft.values[field] } });
  delete state.draft.values[field];
  renderMeasure();
  if (speak) say(`${fieldHi(field)} हटाया`, `${FIELDS[field].en} cleared`);
}

function undo() {
  const last = state.history.pop();
  if (!last) { say('हटाने को कुछ नहीं', 'Nothing to undo'); return; }
  if (last.before) state.draft.values[last.field] = last.before;
  else delete state.draft.values[last.field];
  state.selectedField = last.field;
  renderMeasure(last.field);
  say(`${fieldHi(last.field)} हटाया, फिर से बोलिए`, `${FIELDS[last.field].en} removed, say it again`);
}

function selectField(field, speak = true) {
  ensureDraft();
  state.selectedField = field;
  renderMeasure();
  if (speak) say(`${fieldHi(field)}?`, `${FIELDS[field].en}?`);
}

function markTile(field, status, shown) {
  ensureDraft();
  const v = state.draft.values[field];
  if (v && status) v.status = status;
  renderMeasure();
  if (shown) {
    const el = document.querySelector(`[data-field="${field}"] .note`);
    if (el) el.textContent = `heard ${shown}`;
  }
}

function recallLast() {
  ensureDraft();
  const prev = lastSet(customer());
  if (!prev) { say('पुराना नाप नहीं मिला', 'No earlier measurements for this customer'); return; }
  for (const [field, value] of Object.entries(prev.values)) {
    if (!state.draft.values[field]) state.draft.values[field] = { value, status: 'recalled', source: 'recall' };
  }
  state.draft.garment = prev.garment;
  renderMeasure();
  say('पिछला नाप लगा दिया। जो बदला है वही बोलिए', 'Last measurements loaded. Say only what changed');
}

function setDelivery(day) {
  ensureDraft();
  state.draft.delivery = day;
  renderMeasure();
  say(day ? `डिलीवरी ${dayHi(day)}` : 'कौन सा दिन?', day ? `Delivery ${day}` : 'Which day?');
}
const DAY_HI = { Monday: 'सोमवार', Tuesday: 'मंगलवार', Wednesday: 'बुधवार', Thursday: 'गुरुवार', Friday: 'शुक्रवार',
  Saturday: 'शनिवार', Sunday: 'रविवार', Tomorrow: 'कल', 'Day after tomorrow': 'परसों' };
const dayHi = (d) => DAY_HI[d] || d;

function draftValues() {
  const out = {};
  for (const [f, v] of Object.entries(state.draft ? state.draft.values : {})) out[f] = v.value;
  return out;
}

function saveDraft(announce = true) {
  const c = customer();
  if (!c || !state.draft) return;
  const values = draftValues();
  c.sets.push({
    id: uid(), garment: state.draft.garment, date: new Date().toISOString(), values,
    delivery: state.draft.delivery,
    stats: { handsFree: state.handsFree, taps: state.taps, seconds: Math.round((Date.now() - (state.startedAt || Date.now())) / 1000) },
  });
  c.garment = state.draft.garment;
  persist();
  closeSheet();
  state.pending = null;
  for (const v of Object.values(state.draft.values)) if (v.status !== 'ask') v.status = 'ok';
  renderMeasure();
  if (announce) say('नाप सेव हो गया। भेजना है तो बोलिए भेज दो', 'Saved. Say “bhej do” to send the slip');
}

// ---------------- sheets ----------------
function openSheet(title, bodyHtml, buttons = []) {
  $('sheetTitle').textContent = title;
  $('sheetBody').innerHTML = bodyHtml;
  const actions = $('sheetActions');
  actions.innerHTML = '';
  for (const b of buttons) {
    const el = document.createElement('button');
    el.className = b.className || 'secondary';
    el.textContent = b.label;
    el.addEventListener('click', b.onClick);
    actions.appendChild(el);
  }
  $('sheet').hidden = false;
}
function closeSheet() { $('sheet').hidden = true; }

function openChooseSheet(field, candidates, suggested) {
  const body = `
    <p>${suggested ? 'That value does not fit. Did you mean:' : 'Both sound alike. Which one?'}</p>
    <div class="choice-row">
      ${candidates.map((v) => `<button class="choice secondary" data-choice="${v}">${formatInches(v)}<small>${speakHindi(v)}</small></button>`).join('')}
    </div>
    <p class="muted">Say the number, or tap. · बोलकर या दबाकर चुनें</p>`;
  openSheet(`${FIELDS[field].hi} · ${FIELDS[field].en}`, body, [
    { label: 'Neither · दोबारा बोलूंगी', className: 'ghost', onClick: () => runActions([{ type: 'no' }], 'tap') },
  ]);
  document.querySelectorAll('[data-choice]').forEach((btn) => btn.addEventListener('click', () => {
    runActions([{ type: 'value', value: Number(btn.dataset.choice) }], 'tap');
  }));
}

function openConfirmChangeSheet(field, value, previous) {
  openSheet(`${FIELDS[field].hi} · ${FIELDS[field].en}`,
    `<p>Last visit: <b>${formatInches(previous)}</b> → now <b>${formatInches(value)}</b></p><p class="muted">Say “haan” or “nahi”.</p>`, [
      { label: 'Haan, sahi · Yes', className: 'primary', onClick: () => runActions([{ type: 'yes' }], 'tap') },
      { label: 'Nahi · No', className: 'secondary', onClick: () => runActions([{ type: 'no' }], 'tap') },
    ]);
}

function openReview() {
  ensureDraft();
  const order = GARMENTS[state.draft.garment].fields;
  const extra = Object.keys(state.draft.values).filter((f) => !order.includes(f));
  const rows = [...order, ...extra].map((f) => {
    const v = state.draft.values[f];
    return `<tr><td>${FIELDS[f].hi} <span class="muted">${FIELDS[f].en}</span></td><td>${v ? formatInches(v.value) : '–'}</td></tr>`;
  }).join('');
  const missing = order.filter((f) => !state.draft.values[f]);
  openSheet('Review · नाप सुनिए', `
    <table class="review-table">${rows}</table>
    <p>Delivery: <b>${state.draft.delivery || '–'}</b></p>
    ${missing.length ? `<p class="badge">${missing.length} not filled</p>` : ''}
    <p class="muted">Say “haan” to save or “bhej do” to save and send.</p>`, [
    { label: 'Save · सेव', className: 'primary', onClick: () => saveDraft() },
    { label: 'Save & send · भेजो', className: 'secondary', onClick: async () => { saveDraft(false); await sendSlip(); } },
    { label: 'Edit', className: 'ghost', onClick: () => { closeSheet(); state.pending = null; } },
  ]);
  state.pending = { kind: 'review' };
  const spoken = [...order, ...extra].filter((f) => state.draft.values[f])
    .map((f) => `${fieldHi(f)} ${speakHindi(state.draft.values[f].value)}`).join('; ');
  say(spoken ? `${spoken}. सेव करूँ?` : 'अभी कोई नाप नहीं', spoken ? 'Read back done. Save?' : 'No measurements yet');
}

function openKeypad() {
  ensureDraft();
  const order = GARMENTS[state.draft.garment].fields;
  let field = state.selectedField || order[0];
  let entry = '';
  const render = () => {
    $('keypadDisplay').textContent = entry || '0';
    document.querySelectorAll('[data-pick]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pick === field)));
  };
  openSheet('Keypad · बिना आवाज़', `
    <div class="field-picker">${order.map((f) => `<button class="ghost" data-pick="${f}">${FIELDS[f].hi}</button>`).join('')}</div>
    <div class="keypad-display" id="keypadDisplay">0</div>
    <div class="keypad">${['7', '8', '9', '¼', '4', '5', '6', '½', '1', '2', '3', '¾', '⌫', '0', '.', '✓'].map((k) => `<button data-key="${k}">${k}</button>`).join('')}</div>`,
  [{ label: 'Close', className: 'ghost', onClick: closeSheet }]);
  document.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => { field = b.dataset.pick; render(); }));
  document.querySelectorAll('[data-key]').forEach((b) => b.addEventListener('click', async () => {
    const k = b.dataset.key;
    if (k === '⌫') entry = entry.slice(0, -1);
    else if (k === '✓') {
      if (!entry) return;
      const add = { '¼': 0.25, '½': 0.5, '¾': 0.75 };
      const frac = add[entry.slice(-1)] || 0;
      const value = Number(frac ? entry.slice(0, -1) || 0 : entry) + frac;
      if (Number.isNaN(value)) return;
      entry = '';
      await applyValue(field, value, { source: 'tap' });
      field = state.selectedField || field;
    } else if ('¼½¾'.includes(k)) {
      if (!/[¼½¾]$/.test(entry)) entry += k;
    } else entry += k;
    render();
  }));
  render();
}

function openDictate() {
  openSheet('Dictate · Wispr Flow / typing', `
    <p class="muted">Dictate with Wispr Flow (or any keyboard) into this box, then press Apply. The same parser runs.</p>
    <textarea id="dictateBox" placeholder="seena chhattis, kamar battis aur aadha, baju paune baais"></textarea>`, [
    { label: 'Apply', className: 'primary', onClick: () => {
      const text = $('dictateBox').value.trim();
      closeSheet();
      if (text) handleSpeech([{ transcript: text }], 'voice');
    } },
    { label: 'Cancel', className: 'ghost', onClick: closeSheet },
  ]);
  setTimeout(() => $('dictateBox').focus(), 50);
}

function openNewCustomer() {
  openSheet('New customer · नया कस्टमर', `
    <label>Name <input id="ncName" style="width:100%;padding:10px;border-radius:10px;border:1px solid var(--line)" placeholder="Meena"></label>
    <label style="display:block;margin-top:10px">Phone (optional, for WhatsApp)
      <input id="ncPhone" inputmode="tel" style="width:100%;padding:10px;border-radius:10px;border:1px solid var(--line)" placeholder="10-digit mobile"></label>`, [
    { label: 'Blouse', className: 'primary', onClick: () => createFromSheet('blouse') },
    { label: 'Salwar-kameez', className: 'secondary', onClick: () => createFromSheet('suit') },
  ]);
}
function createFromSheet(garment) {
  const name = $('ncName').value.trim();
  const phone = $('ncPhone').value.replace(/\D/g, '').slice(-10);
  closeSheet();
  startCustomer(name || null, garment);
  if (phone) { customer().phone = phone; persist(); }
}

// ---------------- slip + share ----------------
function drawSlip() {
  const c = customer();
  const canvas = $('slipCanvas');
  const ctx = canvas.getContext('2d');
  const order = GARMENTS[state.draft.garment].fields.filter((f) => state.draft.values[f]);
  canvas.height = 300 + order.length * 64;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#7a2e1d';
  ctx.fillRect(0, 0, canvas.width, 120);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px system-ui, "Noto Sans Devanagari", sans-serif';
  ctx.fillText('नाप पर्ची · Measurement slip', 32, 72);
  ctx.fillStyle = '#241a14';
  ctx.font = 'bold 34px system-ui, "Noto Sans Devanagari", sans-serif';
  ctx.fillText(`${c.name} · ${GARMENTS[state.draft.garment].hi}`, 32, 175);
  ctx.font = '24px system-ui, sans-serif';
  ctx.fillStyle = '#6f625a';
  ctx.fillText(`${new Date().toLocaleDateString('en-IN')}  ·  Delivery: ${state.draft.delivery || '–'}`, 32, 215);
  let y = 280;
  for (const f of order) {
    ctx.fillStyle = '#241a14';
    ctx.font = '30px system-ui, "Noto Sans Devanagari", sans-serif';
    ctx.fillText(`${FIELDS[f].hi}  ${FIELDS[f].en}`, 32, y);
    ctx.font = 'bold 36px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${formatInches(state.draft.values[f].value)}″`, canvas.width - 32, y);
    ctx.textAlign = 'left';
    ctx.strokeStyle = '#e6ddd3';
    ctx.beginPath(); ctx.moveTo(32, y + 20); ctx.lineTo(canvas.width - 32, y + 20); ctx.stroke();
    y += 64;
  }
  return canvas;
}

function slipText() {
  const c = customer();
  const order = GARMENTS[state.draft.garment].fields.filter((f) => state.draft.values[f]);
  const lines = order.map((f) => `${FIELDS[f].hi} (${FIELDS[f].en}): ${formatInches(state.draft.values[f].value)}"`);
  return [`नाप पर्ची · ${c.name} · ${GARMENTS[state.draft.garment].en}`, ...lines,
    `Delivery: ${state.draft.delivery || '-'}`, '— Naap Bol'].join('\n');
}

async function sendSlip() {
  ensureDraft();
  if (!Object.keys(state.draft.values).length) { say('पहले नाप बोलिए', 'Add measurements first'); return; }
  const canvas = drawSlip();
  const text = slipText();
  const c = customer();
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  const file = blob ? new File([blob], `naap-${c.name}.png`, { type: 'image/png' }) : null;
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      say('पर्ची भेज दी', 'Slip shared');
      return;
    } catch { /* user cancelled: fall through to preview */ }
  }
  const url = c.phone ? `https://wa.me/91${c.phone}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`;
  openSheet('Slip · पर्ची', `<img class="slip-preview" alt="Measurement slip" src="${canvas.toDataURL('image/png')}">`, [
    { label: 'Open WhatsApp', className: 'primary', onClick: () => window.open(url, '_blank', 'noopener') },
    { label: 'Download image', className: 'secondary', onClick: () => {
      const a = document.createElement('a'); a.href = canvas.toDataURL('image/png'); a.download = `naap-${c.name}.png`; a.click();
    } },
    { label: 'Close', className: 'ghost', onClick: closeSheet },
  ]);
  say('पर्ची तैयार है', 'Slip ready');
}

// ---------------- rendering ----------------
function show(view) {
  for (const v of ['consent', 'home', 'measure']) $(`${v}View`).hidden = v !== view;
  if (view === 'home') renderHome();
  if (view === 'measure') renderMeasure();
}

function renderHome() {
  const list = $('customerList');
  list.innerHTML = '';
  $('emptyCustomers').hidden = store.customers.length > 0;
  for (const c of store.customers) {
    const li = document.createElement('li');
    const last = lastSet(c);
    li.innerHTML = `<button><span><b>${escapeHtml(c.name)}</b><br><span class="meta">${GARMENTS[c.garment].en} · ${c.sets.length} visit(s)</span></span><span class="meta">${last ? new Date(last.date).toLocaleDateString('en-IN') : 'new'}</span></button>`;
    li.querySelector('button').addEventListener('click', () => {
      state.customerId = c.id;
      state.draft = { garment: c.garment, values: {}, delivery: null };
      state.history = []; state.handsFree = 0; state.taps = 0; state.startedAt = Date.now();
      show('measure');
    });
    list.appendChild(li);
  }
}

function renderMeasure(flashField) {
  const c = customer();
  if (!c || !state.draft) return;
  $('customerName').textContent = c.name;
  $('garmentLabel').textContent = `${GARMENTS[state.draft.garment].en} · ${GARMENTS[state.draft.garment].hi}`;
  $('garmentSelect').value = state.draft.garment;
  $('deliveryLabel').textContent = `Delivery: ${state.draft.delivery || '–'}`;
  const order = GARMENTS[state.draft.garment].fields;
  const extra = Object.keys(state.draft.values).filter((f) => !order.includes(f));
  const tiles = $('tiles');
  tiles.innerHTML = '';
  for (const f of [...order, ...extra]) {
    const v = state.draft.values[f];
    const prev = previousValue(f);
    const btn = document.createElement('button');
    btn.className = `tile ${v ? v.status : ''} ${state.selectedField === f ? 'selected' : ''} ${flashField === f ? 'flash' : ''}`;
    btn.dataset.field = f;
    btn.innerHTML = `<span class="label-hi">${FIELDS[f].hi}</span><span class="label-en">${FIELDS[f].en}</span>
      <span class="value">${v ? formatInches(v.value) : '—'}</span>
      <span class="note">${v && v.status === 'recalled' ? 'last visit' : prev !== null && v && v.value !== prev ? `was ${formatInches(prev)}` : ''}</span>`;
    btn.addEventListener('click', () => { state.selectedField = f; renderMeasure(); openKeypad(); });
    tiles.appendChild(btn);
  }
  $('handsFreeCount').textContent = state.handsFree;
  $('tapCount').textContent = state.taps;
}

function renderMic() {
  const btn = $('micBtn');
  btn.setAttribute('aria-pressed', String(state.listening));
  btn.setAttribute('aria-label', state.listening ? 'Stop listening' : 'Start listening');
  $('micLabel').textContent = state.listening ? 'सुन रही हूँ' : 'बोलिए';
  $('engineDot').className = `dot ${state.listening ? 'live' : engineReady() ? 'ready' : 'warn'}`;
}

function engineReady() {
  return store.settings.engine === 'sarvam' ? state.sarvam === 'ready' : Boolean(Recognition);
}

function renderEngine() {
  const label = store.settings.engine === 'sarvam'
    ? (state.sarvam === 'ready' ? 'Sarvam ready' : 'Sarvam: key not set')
    : (Recognition ? `Browser speech · ${store.settings.lang}` : 'No browser speech: use Dictate/Keypad');
  $('engineLabel').textContent = label;
  $('settingsNote').textContent = `Sarvam: ${state.sarvam}. Browser speech: ${Recognition ? 'available' : 'not available in this browser'}.`;
  renderMic();
}

function setFeedback(text) { $('feedback').textContent = text; }
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }

setInterval(() => {
  if (!state.startedAt || $('measureView').hidden) return;
  const s = Math.round((Date.now() - state.startedAt) / 1000);
  $('timer').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}, 1000);

// ---------------- sample mode (no microphone needed) ----------------
const SAMPLE = [
  'naya customer Meena blouse',
  'seena chhabbis',
  'chhattis',
  'kamar battis aur aadha, kandha chalees',
  'chaudah',
  'baju paune baais, gala aage saat, gala peeche aath',
  'kamar nahi saadhe taintees',
  'lambai pandrah, armhole saadhe solah, baju ghera gyarah',
  'delivery shukravar',
];
async function runSample() {
  setFeedback('Sample input (typed transcripts, not live speech)');
  for (const line of SAMPLE) {
    // The second line simulates a recogniser torn between 26 and 36.
    const alts = line === 'seena chhabbis'
      ? [{ transcript: line, confidence: 0.6 }, { transcript: 'seena chhattis', confidence: 0.3 }]
      : [{ transcript: line, confidence: 0.9 }];
    handleSpeech(alts, 'voice');
    await new Promise((r) => setTimeout(r, 1800));
  }
}

// ---------------- wiring ----------------
$('micBtn').addEventListener('click', () => (state.listening ? stopListening() : startListening()));
$('consentOk').addEventListener('click', () => { store.consent = true; persist(); show('home'); });
$('newCustomerBtn').addEventListener('click', openNewCustomer);
$('sampleBtn').addEventListener('click', runSample);
$('backHome').addEventListener('click', () => { stopListening(); state.customerId = null; state.draft = null; show('home'); });
$('recallBtn').addEventListener('click', () => { state.taps += 1; recallLast(); });
$('reviewBtn').addEventListener('click', () => { state.taps += 1; openReview(); });
$('sendBtn').addEventListener('click', () => { state.taps += 1; sendSlip(); });
$('keypadBtn').addEventListener('click', openKeypad);
$('dictateBtn').addEventListener('click', openDictate);
$('garmentSelect').addEventListener('change', (e) => { ensureDraft(); state.draft.garment = e.target.value; renderMeasure(); });
$('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) { closeSheet(); if (state.pending && state.pending.kind !== 'choose') state.pending = null; } });
$('settingsBtn').addEventListener('click', () => {
  $('langSelect').value = store.settings.lang;
  $('engineSelect').value = store.settings.engine;
  $('echoToggle').checked = store.settings.echo;
  $('beepToggle').checked = store.settings.beep;
  $('settingsDialog').showModal();
});
$('settingsDialog').addEventListener('close', () => {
  store.settings.lang = $('langSelect').value;
  store.settings.engine = $('engineSelect').value === 'sarvam' && state.sarvam !== 'ready' ? 'browser' : $('engineSelect').value;
  store.settings.echo = $('echoToggle').checked;
  store.settings.beep = $('beepToggle').checked;
  persist();
  if (state.listening) { stopListening(); }
  renderEngine();
});
$('wipeBtn').addEventListener('click', () => {
  if (!confirm('Delete all customers and measurements from this phone?')) return;
  store = { consent: true, customers: [], settings: store.settings };
  persist();
  $('settingsDialog').close();
  show('home');
});
$('exportBtn').addEventListener('click', () => {
  const fields = Object.keys(FIELDS);
  const rows = [['customer', 'garment', 'date', 'delivery', ...fields, 'hands_free', 'taps', 'seconds']];
  for (const c of store.customers) for (const s of c.sets) {
    rows.push([c.name, s.garment, s.date, s.delivery || '', ...fields.map((f) => s.values[f] ?? ''), s.stats?.handsFree ?? '', s.stats?.taps ?? '', s.stats?.seconds ?? '']);
  }
  const csv = rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = 'naap-bol-export.csv';
  a.click();
});
document.addEventListener('keydown', (e) => {
  // Space bar toggles the mic (handy with a Bluetooth clicker or foot pedal).
  if (e.code === 'Space' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName) && $('sheet').hidden) {
    e.preventDefault();
    state.listening ? stopListening() : startListening();
  }
});
if (window.speechSynthesis) speechSynthesis.onvoiceschanged = () => {};

async function init() {
  try {
    const res = await fetch('/api/config');
    const cfg = await res.json();
    state.sarvam = cfg.sarvam;
  } catch { state.sarvam = 'key not set'; }
  if (store.settings.engine === 'sarvam' && state.sarvam !== 'ready') store.settings.engine = 'browser';
  renderEngine();
  show(store.consent ? 'home' : 'consent');
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
}
init();
