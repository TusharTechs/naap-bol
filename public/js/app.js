// Naap Bol: the tailor speaks, the measurement book fills itself.
import { parseAlternatives, parseUtterance } from '../shared/parser.js';
import { checkValue } from '../shared/validate.js';
import { FIELDS, GARMENTS } from '../shared/fields.js';
import { speakHindi, formatInches } from '../shared/numbers.js';
import {
  loadStore, saveStore, freshStore, uid, dueDateFrom, formatOrderNo, exportBackup, importBackup,
} from './store.js';
import { configureVoice, say, chime, buzz, prefetch, stopSpeaking, hasHindiVoice } from './voice-out.js';
import * as mic from './speech-in.js';
import { mountFigure, FIELD_GUIDE } from './figure.js';
import { drawSlip, slipText } from './slip.js';
import { renderHome } from './dashboard.js';
import { cardUrl, decodeCard } from '../shared/card.js';
import { sameName } from '../shared/names.js';

// Where the app lives ("/" locally, "/naap-bol/" on GitHub Pages), so links work from any folder.
const appBase = () => location.origin + location.pathname.replace(/[^/]*$/, '');

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let store = loadStore();
const state = {
  view: null,
  customerId: null,
  draft: null, // { garment, values: {field: {value, status, source}}, delivery, savedSetId }
  history: [],
  selectedField: null,
  pending: null,
  listening: false,
  recording: false,
  handsFree: 0,
  taps: 0,
  startedAt: null,
  sarvam: 'key not set',
  figure: null,
  demo: false,
  tutorial: null, // step index or null
  viaWispr: 0, // values that arrived through Wispr Flow on this order
  wisprLive: false,
  lastVia: null,
  query: '',
};

function persist() {
  if (state.demo) return; // the demo never touches real data
  saveStore(store);
}

const customer = () => store.customers.find((c) => c.id === state.customerId) || null;
const lastSet = (c) => (c && c.sets.length ? c.sets[c.sets.length - 1] : null);
const fieldsFor = (garment) => GARMENTS[garment].fields;

// ---------------- small UI helpers ----------------
function setFeedback(text) { $('feedback').textContent = text || ''; }
let toastTimer = 0;
function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}
function transition(fn) {
  const canAnimate = document.startViewTransition && document.visibilityState === 'visible'
    && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!canAnimate) { fn(); return; }
  try {
    const t = document.startViewTransition(fn);
    t.finished.catch(() => {});
    t.ready.catch(() => {});
  } catch { fn(); }
}

const EXAMPLE = { chest: 36, waist: 32.5, hip: 40, shoulder: 14.5, length: 15, sleeve_length: 11.25, sleeve_round: 11, armhole: 16.5,
  front_neck: 7, back_neck: 8, salwar_length: 39, mohri: 7.5, thigh: 23 };
const SUIT_EXAMPLE = { length: 40, sleeve_length: 21.75 };
const example = (f, garment) => (garment === 'suit' && SUIT_EXAMPLE[f]) || EXAMPLE[f];
const echoPart = (f, v) => ({ hi: `${FIELDS[f].hi}, ${speakHindi(v)}`, en: `${FIELDS[f].en} ${formatInches(v)}` });
const nextPart = (f) => ({ hi: `अब ${FIELDS[f].hi}`, en: `Next, ${FIELDS[f].en}` });
function speak(parts) {
  const list = Array.isArray(parts) ? parts : [parts];
  setFeedback(list.map((p) => p.hi).join(' · '));
  return say(list);
}

// ---------------- voice in ----------------
mic.onSpeech({
  interim: (text) => { $('interim').textContent = text; },
  final: (alts) => { $('interim').textContent = ''; handleSpeech(alts, 'voice'); },
  level: (v) => $('micBtn').style.setProperty('--level', v.toFixed(3)),
  error: (kind) => {
    if (kind === 'blocked') setFeedback('Microphone blocked. Allow mic access, or use Keypad / Dictate.');
    if (kind === 'network') setFeedback('No network for speech. Keypad and Dictate still work; your data is safe on this phone.');
  },
  state: (on) => { state.listening = on; renderMic(); },
});

// ---------------- Wispr Flow as the voice engine ----------------
// Wispr Flow (desktop app) types whatever is said into the focused field. Naap Bol keeps
// one capture field focused, applies each dictation the moment it lands, and clears it,
// so Wispr Flow becomes a speech engine with no Apply button. The tailor uses Wispr Flow's
// own shortcut (hold to talk, or its hands-free shortcut). Wispr Flow's deeplinks are not
// used: opening one brings the Wispr Flow window to the front, and the text lands there.
const isWispr = () => store.settings.engine === 'wispr';
let wisprTimer = null;

function focusWispr() {
  if (!isWispr() || state.demo || $('settingsDialog').open) return;
  const active = document.activeElement;
  const typing = active && active !== $('wisprCatch') && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName);
  if (!typing) $('wisprCatch').focus({ preventScroll: true });
}

async function applyWispr() {
  clearTimeout(wisprTimer);
  const box = $('wisprCatch');
  const text = box.value.trim();
  box.value = '';
  if (!text) return;
  state.viaWispr += 1;
  state.lastVia = 'Wispr Flow';
  if (!state.startedAt) state.startedAt = Date.now();
  await handleSpeech([{ transcript: text }], 'voice');
  state.lastVia = null;
  focusWispr();
}

function toggleWispr() {
  focusWispr();
  $('wisprWrap').classList.remove('nudge');
  void $('wisprWrap').offsetWidth; // restart the nudge animation
  $('wisprWrap').classList.add('nudge');
  setFeedback('Wispr Flow की key दबाकर बोलिए · Hold your Wispr Flow key (or its hands-free shortcut) and speak');
}

$('wisprCatch').addEventListener('input', (e) => {
  clearTimeout(wisprTimer);
  // Wispr Flow pastes a whole dictation at once; typed text waits for a pause.
  const pasted = !e.inputType || e.inputType === 'insertFromPaste' || e.inputType === 'insertReplacementText';
  wisprTimer = setTimeout(applyWispr, pasted ? 250 : 1200);
});
$('wisprCatch').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); applyWispr(); }
});
$('wisprCatch').addEventListener('click', (e) => e.stopPropagation());
window.addEventListener('focus', () => setTimeout(focusWispr, 0));
document.addEventListener('click', () => setTimeout(focusWispr, 0));

async function toggleMic() {
  if (isWispr()) { toggleWispr(); return; }
  if (store.settings.engine === 'sarvam' && state.sarvam === 'ready') {
    if (state.recording) {
      state.recording = false;
      mic.stopClip();
      renderMic();
      return;
    }
    try {
      state.recording = true;
      renderMic();
      const blob = await mic.recordClip();
      setFeedback('Sarvam: सुन रहे हैं… transcribing');
      const transcript = await mic.transcribeClip(blob);
      await handleSpeech([{ transcript }], 'voice');
    } catch (err) {
      state.recording = false;
      store.settings.engine = 'browser';
      persist();
      renderEngine();
      setFeedback(`Sarvam unavailable (${err.message}). Switched to browser speech.`);
    }
    return;
  }
  if (state.listening) {
    mic.stopListening();
    state.listening = false;
  } else {
    if (!mic.speechSupport.browser) {
      setFeedback('This browser has no speech recognition. Use Chrome, or Keypad / Dictate.');
      return;
    }
    state.listening = await mic.startListening(store.settings.lang);
    if (!state.startedAt) state.startedAt = Date.now();
  }
  renderMic();
}

// ---------------- the pipeline ----------------
const CMD_LABEL = {
  undo: '↶ हटाओ', save: '✓ सुनाओ', send: '➤ भेजो', recall: '↺ पुराना नाप', yes: '✓ हाँ', no: '✗ नहीं',
};

function renderParse(parsed) {
  const box = $('parse');
  if (!parsed.tokens.length) return;
  const covered = new Array(parsed.tokens.length).fill(-1);
  parsed.spans.forEach(([s, e], k) => { for (let i = s; i < e; i += 1) covered[i] = k; });
  let html = '';
  let i = 0;
  while (i < parsed.tokens.length) {
    const k = covered[i];
    if (k < 0) {
      html += `<span class="tok junk">${esc(parsed.tokens[i])}</span>`;
      i += 1;
      continue;
    }
    const [s, e] = parsed.spans[k];
    const a = parsed.actions[k];
    const said = esc(parsed.tokens.slice(s, e).join(' '));
    if (a.type === 'set') {
      html += `<span class="pchip set${a.fuzzyField ? ' fuzzy' : ''}"><span class="said">${said}</span><span class="arrow">→</span>${FIELDS[a.field].hi} <span class="val">${formatInches(a.value)}″</span></span>`;
    } else if (a.type === 'value') {
      html += `<span class="pchip value"><span class="said">${said}</span><span class="arrow">→</span><span class="val">${formatInches(a.value)}</span></span>`;
    } else if (a.type === 'newCustomer') {
      html += `<span class="pchip cmd">＋ ${esc(a.name || 'customer')}${a.garment ? ` · ${GARMENTS[a.garment].hi}` : ''}</span>`;
    } else if (a.type === 'openCustomer') {
      html += `<span class="pchip cmd">📖 ${esc(a.name)}</span>`;
    } else if (a.type === 'delivery') {
      html += `<span class="pchip cmd">📅 ${esc(a.day || '?')}</span>`;
    } else if (a.type === 'select' || a.type === 'clear') {
      html += `<span class="pchip cmd">${FIELDS[a.field].hi}${a.type === 'clear' ? ' ↶' : '?'}</span>`;
    } else {
      html += `<span class="pchip cmd">${CMD_LABEL[a.type] || a.type}</span>`;
    }
    i = e;
  }
  if (state.lastVia) html = `<span class="pchip-via">via ${esc(state.lastVia)}</span>${html}`;
  box.innerHTML = html;
}

async function handleSpeech(alts, source) {
  const text = alts[0] ? alts[0].transcript : '';
  const parsed = source === 'voice' ? parseAlternatives(alts) : parseUtterance(text);
  if (parsed.tokens.length) renderParse(parsed);
  if (parsed.actions.length === 0) {
    if (text.trim()) await speak({ hi: 'समझ नहीं आया, फिर से बोलिए', en: 'Did not catch that, please repeat' });
    return;
  }
  await runActions(parsed.actions, source);
}

async function runActions(actions, source) {
  let reviewOpened = false; // a review opened by this same utterance
  for (const action of actions) {
    // "sunao, haan, bhej do" in one breath would confirm before the read-back is heard.
    // A confirmation only counts in a later utterance, after the tailor has listened.
    if (reviewOpened && ['yes', 'send', 'save'].includes(action.type)) {
      setFeedback('पहले नाप सुन लीजिए, फिर "हाँ" बोलिए · Listen to the read-back, then say "haan"');
      break;
    }
    if (state.pending && await answerPending(action, source)) { tutorialHook(action); continue; }
    if (action.type === 'save') reviewOpened = true;
    switch (action.type) {
      case 'newCustomer': await startCustomer(action.name, action.garment); break;
      case 'openCustomer': await openCustomerByName(action.name); break;
      case 'recall': await recallLast(); break;
      case 'select': await selectField(action.field); break;
      case 'set': await applyValue(action.field, action.value, { ...action, source }); break;
      case 'value':
        if (state.selectedField) await applyValue(state.selectedField, action.value, { ...action, source });
        else await speak({ hi: 'कौन सा नाप?', en: 'Which measurement?' });
        break;
      case 'clear': await clearField(action.field); break;
      case 'undo': await undo(); break;
      case 'save': await openReview(); break;
      case 'send': await sendSlip(); break;
      case 'delivery': await setDelivery(action.day); break;
      case 'yes': case 'no': break;
      default: break;
    }
    tutorialHook(action);
  }
}

function ensureDraft() {
  if (!state.customerId) startCustomerSync(null, 'blouse');
  if (!state.draft) state.draft = { garment: customer().garment || 'blouse', values: {}, delivery: null, savedSetId: null };
}

function startCustomerSync(name, garment) {
  const clean = (name || '').trim();
  let c = clean ? store.customers.find((x) => sameName(x.name, clean)) : null;
  if (!c) {
    c = { id: uid(), name: clean || `Customer ${store.customers.length + 1}`, phone: '', garment: garment || 'blouse', sets: [], createdAt: new Date().toISOString() };
    store.customers.unshift(c);
  }
  if (garment) c.garment = garment;
  persist();
  state.customerId = c.id;
  state.draft = { garment: c.garment, values: {}, delivery: null, savedSetId: null };
  state.history = [];
  state.handsFree = 0;
  state.taps = 0;
  state.viaWispr = 0;
  state.startedAt = Date.now();
  state.selectedField = fieldsFor(c.garment)[0];
  return c;
}

async function startCustomer(name, garment) {
  const c = startCustomerSync(name, garment);
  show('measure');
  const first = fieldsFor(c.garment)[0];
  prefetch(fieldsFor(c.garment).map((f) => nextPart(f).hi));
  const parts = [{ hi: `${c.name}, ${GARMENTS[c.garment].hi}`, en: `${c.name}, ${GARMENTS[c.garment].en}` }];
  if (store.settings.guided) parts.push(c.sets.length ? { hi: 'पुराना नाप चाहिए तो बोलिए पुराना नाप', en: 'Say purana naap to load the last visit' } : nextPart(first));
  await speak(parts);
}

async function openCustomerByName(name) {
  const c = store.customers.find((x) => sameName(x.name, name));
  if (!c) {
    await speak({ hi: `${name} नाम का कस्टमर नहीं मिला। नया बनाना हो तो बोलिए नया कस्टमर ${name}`, en: `No customer called ${name}. Say naya customer ${name} to add one` });
    return;
  }
  openCustomer(c);
  const last = lastSet(c);
  await speak(last
    ? { hi: `${c.name}, पिछला नाप ${new Date(last.date).toLocaleDateString('hi-IN', { day: 'numeric', month: 'long' })} का। बोलिए पुराना नाप`, en: `${c.name}, last measured ${new Date(last.date).toLocaleDateString('en-IN')}. Say purana naap` }
    : { hi: `${c.name}`, en: c.name });
}

function previousValue(field) {
  const prev = lastSet(customer());
  return prev && typeof prev.values[field] === 'number' ? prev.values[field] : null;
}

function nextEmptyField(after) {
  const order = fieldsFor(state.draft.garment);
  const start = after ? Math.max(0, order.indexOf(after) + 1) : 0;
  for (let k = 0; k < order.length; k += 1) {
    const f = order[(start + k) % order.length];
    const v = state.draft.values[f];
    if (!v || v.status === 'recalled') return f;
  }
  return null;
}

async function applyValue(field, value, meta = {}) {
  ensureDraft();
  const check = checkValue({
    field, garment: state.draft.garment, value, previous: previousValue(field),
    altValues: meta.altValues || [], confidence: meta.confidence ?? null,
  });
  if (check.status === 'ok') {
    commit(field, value, 'ok', meta.source);
    chime.ok();
    buzz(15);
    await speak(afterCommitParts(field, value));
  } else if (check.status === 'ask' || check.status === 'suggest') {
    state.pending = { kind: 'choose', field, candidates: check.candidates, source: meta.source };
    chime.ask();
    buzz([20, 60, 20]);
    renderMeasure();
    openChooseSheet(field, check.candidates, check.status === 'suggest');
    const words = check.candidates.map((v) => speakHindi(v)).join(' या ');
    await speak({ hi: `${FIELDS[field].hi}, ${words}?`, en: `${FIELDS[field].en}: ${check.candidates.map(formatInches).join(' or ')}?` });
  } else if (check.status === 'out') {
    state.selectedField = field;
    chime.bad();
    renderMeasure();
    const note = document.querySelector(`[data-tile="${field}"] .t-note`);
    if (note) note.textContent = `heard ${formatInches(value)}: out of range`;
    await speak({ hi: `${FIELDS[field].hi} ${speakHindi(value)} सही नहीं लगता, फिर से बोलिए`, en: `${FIELDS[field].en} ${formatInches(value)} looks wrong, please repeat` });
  } else if (check.status === 'confirm-change') {
    commit(field, value, 'changed', meta.source);
    state.pending = { kind: 'confirm-change', field, previous: check.previous };
    chime.ask();
    openConfirmChangeSheet(field, value, check.previous);
    const diff = Math.abs(value - check.previous);
    await speak({ hi: `${FIELDS[field].hi} पिछली बार से ${speakHindi(diff)} इंच ${value > check.previous ? 'ज़्यादा' : 'कम'}। सही है?`,
      en: `${FIELDS[field].en} changed by ${formatInches(diff)} inches since last time. Correct?` });
  }
}

function afterCommitParts(field, value) {
  const parts = [echoPart(field, value)];
  if (!store.settings.guided) return parts;
  const next = nextEmptyField(field);
  if (next) parts.push(nextPart(next));
  else parts.push({ hi: 'सब नाप हो गए। डिलीवरी का दिन बोलिए, या सुनाओ', en: 'All measurements done. Say the delivery day, or review' });
  return parts;
}

async function answerPending(action, source) {
  const p = state.pending;
  if (p.kind === 'choose') {
    let chosen = null;
    if (action.type === 'value' || action.type === 'set') {
      if (action.type === 'set' && action.field !== p.field) return false;
      chosen = p.candidates.find((c) => c === action.value) ?? action.value;
    } else if (action.type === 'yes') {
      chosen = p.candidates[0];
    } else if (action.type === 'no' || action.type === 'undo') {
      closeSheet();
      state.pending = null;
      state.selectedField = p.field;
      renderMeasure();
      await speak({ hi: 'ठीक है, फिर से बोलिए', en: 'Okay, please say it again' });
      return true;
    } else {
      return false;
    }
    closeSheet();
    state.pending = null;
    await applyValueChosen(p.field, chosen, source);
    return true;
  }
  if (p.kind === 'confirm-change') {
    if (action.type === 'yes') {
      closeSheet();
      state.pending = null;
      state.draft.values[p.field].status = 'ok';
      renderMeasure();
      chime.ok();
      const next = store.settings.guided ? nextEmptyField(p.field) : null;
      await speak(next ? [{ hi: 'ठीक है', en: 'Okay' }, nextPart(next)] : { hi: 'ठीक है', en: 'Okay' });
      return true;
    }
    if (action.type === 'no' || action.type === 'undo') {
      closeSheet();
      state.pending = null;
      await clearField(p.field, false);
      state.selectedField = p.field;
      renderMeasure();
      await speak({ hi: `${FIELDS[p.field].hi} फिर से बोलिए`, en: `Say ${FIELDS[p.field].en} again` });
      return true;
    }
    closeSheet();
    state.pending = null;
    return false;
  }
  if (p.kind === 'review') {
    if (action.type === 'yes' || action.type === 'save') { await saveDraft(); return true; }
    if (action.type === 'send') { await saveDraft(false); await sendSlip(); return true; }
    if (action.type === 'no') { closeSheet(); state.pending = null; await speak({ hi: 'ठीक है, बदलिए', en: 'Okay, make changes' }); return true; }
    closeSheet();
    state.pending = null;
    return false;
  }
  return false;
}

async function applyValueChosen(field, value, source) {
  commit(field, value, 'ok', source);
  chime.ok();
  buzz(15);
  await speak(afterCommitParts(field, value));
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

async function clearField(field, announce = true) {
  if (!state.draft || !state.draft.values[field]) return;
  state.history.push({ field, before: { ...state.draft.values[field] } });
  delete state.draft.values[field];
  state.selectedField = field;
  renderMeasure();
  if (announce) await speak({ hi: `${FIELDS[field].hi} हटाया, फिर से बोलिए`, en: `${FIELDS[field].en} cleared, say it again` });
}

async function undo() {
  const last = state.history.pop();
  if (!last) { await speak({ hi: 'हटाने को कुछ नहीं', en: 'Nothing to undo' }); return; }
  if (last.before) state.draft.values[last.field] = last.before;
  else delete state.draft.values[last.field];
  state.selectedField = last.field;
  renderMeasure(last.field);
  await speak({ hi: `${FIELDS[last.field].hi} हटाया, फिर से बोलिए`, en: `${FIELDS[last.field].en} removed, say it again` });
}

async function selectField(field) {
  ensureDraft();
  state.selectedField = field;
  renderMeasure();
  await speak({ hi: `${FIELDS[field].hi}?`, en: `${FIELDS[field].en}?` });
}

async function recallLast() {
  ensureDraft();
  const prev = lastSet(customer());
  if (!prev) { await speak({ hi: 'पुराना नाप नहीं मिला', en: 'No earlier measurements for this customer' }); return; }
  state.draft.garment = prev.garment;
  for (const [field, value] of Object.entries(prev.values)) {
    if (!state.draft.values[field]) state.draft.values[field] = { value, status: 'recalled', source: 'recall' };
  }
  state.selectedField = nextEmptyField();
  renderMeasure();
  await speak({ hi: 'पिछला नाप लगा दिया। जो बदला है वही बोलिए', en: 'Last measurements loaded. Say only what changed' });
}

const DAY_HI = { Monday: 'सोमवार', Tuesday: 'मंगलवार', Wednesday: 'बुधवार', Thursday: 'गुरुवार', Friday: 'शुक्रवार',
  Saturday: 'शनिवार', Sunday: 'रविवार', Tomorrow: 'कल', 'Day after tomorrow': 'परसों' };

async function setDelivery(day) {
  ensureDraft();
  state.draft.delivery = day;
  renderMeasure();
  if (!day) { await speak({ hi: 'कौन सा दिन?', en: 'Which day?' }); return; }
  const date = new Date(dueDateFrom(day)).toLocaleDateString('hi-IN', { day: 'numeric', month: 'long' });
  await speak({ hi: `डिलीवरी ${DAY_HI[day] || day}, ${date}`, en: `Delivery ${day}` });
}

async function saveDraft(announce = true) {
  const c = customer();
  if (!c || !state.draft) return null;
  const values = {};
  for (const [f, v] of Object.entries(state.draft.values)) values[f] = v.value;
  if (!Object.keys(values).length) { await speak({ hi: 'पहले नाप बोलिए', en: 'Add measurements first' }); return null; }
  let set = state.draft.savedSetId ? c.sets.find((s) => s.id === state.draft.savedSetId) : null;
  if (!set) {
    set = { id: uid(), orderNo: store.nextOrderNo++, date: new Date().toISOString() };
    c.sets.push(set);
    state.draft.savedSetId = set.id;
  }
  Object.assign(set, {
    garment: state.draft.garment, values, delivery: state.draft.delivery,
    dueDate: dueDateFrom(state.draft.delivery, new Date(set.date)),
    stats: { handsFree: state.handsFree, taps: state.taps, viaWispr: state.viaWispr, engine: store.settings.engine, seconds: Math.round((Date.now() - (state.startedAt || Date.now())) / 1000) },
  });
  c.garment = state.draft.garment;
  persist();
  closeSheet();
  state.pending = null;
  for (const v of Object.values(state.draft.values)) v.status = 'ok';
  renderMeasure();
  toast(`✓ ${formatOrderNo(set.orderNo)} saved`);
  if (announce) await speak({ hi: 'नाप सेव हो गया। पर्ची भेजनी हो तो बोलिए भेज दो', en: 'Saved. Say bhej do to send the slip' });
  return set;
}

// ---------------- sheets ----------------
function openSheet(title, bodyHtml, buttons = []) {
  $('sheetTitle').textContent = title;
  $('sheetBody').innerHTML = bodyHtml;
  const actions = $('sheetActions');
  actions.innerHTML = '';
  for (const b of buttons) {
    const el = document.createElement('button');
    el.className = `btn ${b.className || 'soft'}`;
    el.textContent = b.label;
    el.addEventListener('click', b.onClick);
    actions.appendChild(el);
  }
  $('sheet').hidden = false;
}
function closeSheet() { $('sheet').hidden = true; setTimeout(focusWispr, 0); }

function openChooseSheet(field, candidates, suggested) {
  openSheet(`${FIELDS[field].hi} · ${FIELDS[field].en}`, `
    <p>${suggested ? 'That value cannot be right for this measurement. Did you mean:' : 'These two sound alike. Which one did you say?'}</p>
    <div class="choice-row">${candidates.map((v, i) => `<button class="choice${suggested && i === 0 ? ' suggested' : ''}" data-choice="${v}">${suggested ? `<em class="choice-tag">${i === 0 ? 'ठीक लगता है · fits' : 'सुना · heard, out of range'}</em>` : ''}${formatInches(v)}<small>${speakHindi(v)}</small></button>`).join('')}</div>
    <p class="muted small">Say the number, or tap · बोलकर या दबाकर चुनें</p>`, [
    { label: 'Neither · दोबारा बोलूँगी', className: 'ghost', onClick: () => runActions([{ type: 'no' }], 'tap') },
  ]);
  document.querySelectorAll('[data-choice]').forEach((btn) => btn.addEventListener('click', () => runActions([{ type: 'value', value: Number(btn.dataset.choice) }], 'tap')));
}

function openConfirmChangeSheet(field, value, previous) {
  openSheet(`${FIELDS[field].hi} · ${FIELDS[field].en}`, `
    <div class="choice-row"><div class="choice" style="cursor:default">${formatInches(previous)}<small>last visit</small></div>
    <div class="choice suggested" style="cursor:default">${formatInches(value)}<small>now</small></div></div>
    <p class="muted small">Say “haan” to keep the new value, or “nahi”.</p>`, [
    { label: 'हाँ, सही · Yes', className: 'primary', onClick: () => runActions([{ type: 'yes' }], 'tap') },
    { label: 'नहीं · No', className: 'soft', onClick: () => runActions([{ type: 'no' }], 'tap') },
  ]);
}

async function openReview() {
  ensureDraft();
  const order = fieldsFor(state.draft.garment);
  const extra = Object.keys(state.draft.values).filter((f) => !order.includes(f));
  const all = [...order, ...extra];
  const rows = all.map((f) => {
    const v = state.draft.values[f];
    return `<tr><td>${FIELDS[f].hi} <span class="muted small">${FIELDS[f].en}</span></td><td>${v ? `${formatInches(v.value)}″` : '–'}</td></tr>`;
  }).join('');
  const missing = order.filter((f) => !state.draft.values[f]);
  openSheet('सुनिए · Review', `
    <table class="review-table">${rows}</table>
    <p>Delivery: <b>${state.draft.delivery ? `${DAY_HI[state.draft.delivery] || state.draft.delivery}` : '–'}</b>${missing.length ? ` · <span class="tag today">${missing.length} not filled</span>` : ''}</p>
    <p class="muted small">Say “haan” to save, or “bhej do” to save and send.</p>`, [
    { label: 'Save · सेव', className: 'primary', onClick: () => saveDraft() },
    { label: 'Save & send · भेजो', className: 'soft', onClick: async () => { await saveDraft(false); await sendSlip(); } },
    { label: 'Edit', className: 'ghost', onClick: () => { closeSheet(); state.pending = null; } },
  ]);
  state.pending = { kind: 'review' };
  const filled = all.filter((f) => state.draft.values[f]);
  if (!filled.length) { await speak({ hi: 'अभी कोई नाप नहीं', en: 'No measurements yet' }); return; }
  await speak([...filled.map((f) => echoPart(f, state.draft.values[f].value)), { hi: 'सेव करूँ?', en: 'Save?' }]);
}

function openKeypad() {
  ensureDraft();
  const order = fieldsFor(state.draft.garment);
  let field = state.selectedField || order[0];
  let entry = '';
  const render = () => {
    $('kpDisplay').textContent = entry || '0';
    document.querySelectorAll('[data-pick]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pick === field)));
  };
  openSheet('Keypad · बिना आवाज़', `
    <div class="field-picker">${order.map((f) => `<button data-pick="${f}">${FIELDS[f].hi}</button>`).join('')}</div>
    <div class="keypad-display" id="kpDisplay" style="margin-top:10px">0</div>
    <div class="keypad">${['7', '8', '9', '¼', '4', '5', '6', '½', '1', '2', '3', '¾', '⌫', '0', '.', '✓'].map((k) => `<button data-key="${k}"${k === '✓' ? ' class="go"' : ''}>${k}</button>`).join('')}</div>`,
  [{ label: 'Close', className: 'ghost', onClick: closeSheet }]);
  document.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => { field = b.dataset.pick; render(); }));
  document.querySelectorAll('[data-key]').forEach((b) => b.addEventListener('click', async () => {
    const k = b.dataset.key;
    if (k === '⌫') entry = entry.slice(0, -1);
    else if (k === '✓') {
      if (!entry) return;
      const frac = { '¼': 0.25, '½': 0.5, '¾': 0.75 }[entry.slice(-1)] || 0;
      const value = Number(frac ? entry.slice(0, -1) || 0 : entry) + frac;
      if (Number.isNaN(value)) return;
      entry = '';
      await applyValue(field, value, { source: 'tap' });
      if (!$('sheet').hidden && $('kpDisplay')) field = state.selectedField || field;
      else return;
    } else if ('¼½¾'.includes(k)) { if (!/[¼½¾]$/.test(entry)) entry += k; } else entry += k;
    if ($('kpDisplay')) render();
  }));
  render();
}

function openDictate() {
  openSheet('Dictate · Wispr Flow / keyboard', `
    <p class="muted small">Dictate with Wispr Flow (or any keyboard) into this box and press Apply. The same parser runs.</p>
    <textarea id="dictateBox" placeholder="seena chhattis, kamar battis aur aadha, baju paune baais"></textarea>`, [
    { label: 'Apply', className: 'primary', onClick: () => { const t = $('dictateBox').value.trim(); closeSheet(); if (t) handleSpeech([{ transcript: t }], 'voice'); } },
    { label: 'Cancel', className: 'ghost', onClick: closeSheet },
  ]);
  setTimeout(() => $('dictateBox').focus(), 60);
}

function openGuide(field) {
  const [hi, en] = FIELD_GUIDE[field];
  openSheet(`${FIELDS[field].hi} · ${FIELDS[field].en}`, `
    <div id="guideArt" class="guide-art"></div>
    <p style="font-size:1.1rem;font-weight:600">${hi}</p><p class="muted">${en}</p>
    <p class="small">Say: <b>${FIELDS[field].hi} ${speakHindi(example(field, state.draft && state.draft.garment))}</b> · <i>${FIELDS[field].roman} ${speakHindi(example(field, state.draft && state.draft.garment), 'roman')}</i></p>`, [
    { label: 'बोल दें · Speak it', className: 'primary', onClick: () => { closeSheet(); state.selectedField = field; renderMeasure(); if (!state.listening) toggleMic(); } },
    { label: 'Keypad', className: 'soft', onClick: () => { closeSheet(); state.selectedField = field; openKeypad(); } },
    { label: 'Close', className: 'ghost', onClick: closeSheet },
  ]);
  const garment = state.draft ? state.draft.garment : (GARMENTS.blouse.fields.includes(field) ? 'blouse' : 'suit');
  const fig = mountFigure($('guideArt'), garment, fieldsFor(garment).includes(field) ? fieldsFor(garment) : [field], () => {});
  fig.update({}, field, null);
  speak({ hi, en });
}

function openNewCustomer() {
  openSheet('नया कस्टमर · New customer', `
    <label class="settings" style="display:block">Name<input id="ncName" placeholder="Seema"></label>
    <label class="settings" style="display:block">Phone (optional, for WhatsApp)<input id="ncPhone" inputmode="tel" placeholder="10-digit mobile"></label>
    <p class="muted small">Tip: you can also just say “naya customer Seema blouse”.</p>`, [
    { label: 'ब्लाउज · Blouse', className: 'primary', onClick: () => createFromSheet('blouse') },
    { label: 'सूट · Salwar-kameez', className: 'soft', onClick: () => createFromSheet('suit') },
  ]);
  setTimeout(() => $('ncName').focus(), 60);
}
function createFromSheet(garment) {
  const name = $('ncName').value.trim();
  const phone = $('ncPhone').value.replace(/\D/g, '').slice(-10);
  closeSheet();
  startCustomer(name || null, garment).then(() => {});
  if (phone) { customer().phone = phone; persist(); }
}

// ---------------- slip ----------------
async function sendSlip() {
  ensureDraft();
  if (!Object.keys(state.draft.values).length) { await speak({ hi: 'पहले नाप बोलिए', en: 'Add measurements first' }); return; }
  const set = await saveDraft(false);
  if (!set) return;
  const c = customer();
  const order = { customer: c.name, garment: set.garment, values: set.values, delivery: set.delivery, dueDate: set.dueDate, orderNo: set.orderNo, date: set.date };
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  const link = cardUrl(appBase(), { name: c.name, garment: set.garment, values: set.values, date: set.date });
  const canvas = drawSlip($('slipCanvas'), order, store.shop, link);
  const text = slipText(order, store.shop, link);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  const file = blob ? new File([blob], `${formatOrderNo(set.orderNo)}-${c.name}.png`, { type: 'image/png' }) : null;
  if (file && navigator.canShare && navigator.canShare({ files: [file] }) && !state.demo) {
    try {
      await navigator.share({ files: [file], text });
      await speak({ hi: 'पर्ची भेज दी', en: 'Slip shared' });
      return;
    } catch { /* cancelled: show the preview */ }
  }
  const url = c.phone ? `https://wa.me/91${c.phone}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`;
  openSheet(`पर्ची · ${formatOrderNo(set.orderNo)}`, `<img class="slip-preview" alt="Measurement slip" src="${canvas.toDataURL('image/png')}">`, [
    { label: 'WhatsApp', className: 'primary', onClick: () => window.open(url, '_blank', 'noopener') },
    { label: 'Download', className: 'soft', onClick: () => { const a = document.createElement('a'); a.href = canvas.toDataURL('image/png'); a.download = file ? file.name : 'slip.png'; a.click(); } },
    { label: 'Close', className: 'ghost', onClick: closeSheet },
  ]);
  await speak({ hi: 'पर्ची तैयार है', en: 'Slip ready' });
}

// ---------------- Naap Card: scan or open a customer's portable measurements ----------------
let scanStream = null;
function stopScan() {
  if (scanStream) scanStream.getTracks().forEach((t) => t.stop());
  scanStream = null;
}

async function openScan() {
  const canScan = 'BarcodeDetector' in window && navigator.mediaDevices;
  openSheet('नाप कार्ड स्कैन · Scan a Naap Card', `
    ${canScan ? '<video id="scanVideo" playsinline muted style="width:100%;border-radius:16px;background:#000;max-height:320px;object-fit:cover"></video><p class="muted small">Point the camera at the QR code on the customer\'s slip.</p>'
    : '<p class="muted small">This browser cannot scan QR codes. Paste the Naap Card link instead.</p>'}
    <label class="settings" style="display:block">Or paste the card link<input id="cardPaste" placeholder="https://…/#card=…"></label>`, [
    { label: 'Use link', className: 'primary', onClick: () => { const v = $('cardPaste').value.trim(); if (v) { stopScan(); importCardCode(v); } } },
    { label: 'Close', className: 'ghost', onClick: () => { stopScan(); closeSheet(); } },
  ]);
  if (!canScan) return;
  try {
    const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const video = $('scanVideo');
    video.srcObject = scanStream;
    await video.play();
    const loop = async () => {
      if (!scanStream || $('sheet').hidden) { stopScan(); return; }
      try {
        const codes = await detector.detect(video);
        const hit = codes.find((c) => String(c.rawValue).includes('#card='));
        if (hit) { stopScan(); importCardCode(hit.rawValue); return; }
      } catch { /* frame not ready */ }
      requestAnimationFrame(loop);
    };
    loop();
  } catch {
    toast('Camera not available. Paste the link instead.');
  }
}

function importCardCode(code) {
  let card;
  try { card = decodeCard(code); } catch (err) { toast(`✗ ${err.message}`); return; }
  const rows = Object.entries(card.values).map(([f, v]) => `<tr><td>${FIELDS[f].hi} <span class="muted small">${FIELDS[f].en}</span></td><td>${formatInches(v)}″</td></tr>`).join('');
  openSheet(`नाप कार्ड · ${card.name}`, `
    <p class="muted small">${GARMENTS[card.garment].hi} · measured ${card.date || ''}. Imported cards are kept separate from your own orders.</p>
    <table class="review-table">${rows}</table>`, [
    { label: 'Add to my book · जोड़ें', className: 'primary', onClick: () => addImportedCard(card) },
    { label: 'Cancel', className: 'ghost', onClick: closeSheet },
  ]);
}

function addImportedCard(card) {
  let c = store.customers.find((x) => sameName(x.name, card.name));
  if (!c) {
    c = { id: uid(), name: card.name, phone: '', garment: card.garment, sets: [], createdAt: new Date().toISOString() };
    store.customers.unshift(c);
  }
  c.sets.push({ id: uid(), imported: true, garment: card.garment, values: card.values, date: card.date ? new Date(card.date).toISOString() : new Date().toISOString() });
  persist();
  closeSheet();
  if (location.hash.startsWith('#card=')) history.replaceState(null, '', location.pathname);
  toast(`✓ ${card.name}: naap card added`);
  openCustomer(c);
  speak({ hi: `${c.name} का नाप कार्ड जुड़ गया। बोलिए पुराना नाप`, en: 'Naap card added. Say purana naap to use it' });
}

function checkCardLink() {
  if (location.hash.startsWith('#card=') && store.consent) importCardCode(location.hash);
}

// ---------------- rendering ----------------
function show(view) {
  transition(() => {
    state.view = view;
    for (const v of ['consent', 'home', 'measure']) $(`${v}View`).hidden = v !== view;
    if (view === 'home') renderHomeView();
    if (view === 'measure') renderMeasure();
    window.scrollTo({ top: 0 });
  });
}

function renderHomeView() {
  renderHome(store, {
    query: state.query,
    onOpen: (c) => openCustomer(c),
    onDelivered: (c, set) => { set.delivered = new Date().toISOString(); persist(); renderHomeView(); toast(`✓ ${formatOrderNo(set.orderNo)} delivered`); },
  });
}

function openCustomer(c) {
  state.customerId = c.id;
  state.draft = { garment: c.garment, values: {}, delivery: null, savedSetId: null };
  state.history = [];
  state.handsFree = 0;
  state.taps = 0;
  state.viaWispr = 0;
  state.startedAt = Date.now();
  state.selectedField = fieldsFor(c.garment)[0];
  show('measure');
}

function renderMeasure(popField) {
  const c = customer();
  if (!c || !state.draft) return;
  const garment = state.draft.garment;
  const order = fieldsFor(garment);
  $('customerName').textContent = c.name;
  const saved = state.draft.savedSetId ? c.sets.find((s) => s.id === state.draft.savedSetId) : null;
  $('orderChip').textContent = saved ? formatOrderNo(saved.orderNo) : `New order · ${formatOrderNo(store.nextOrderNo)}`;
  $('deliveryChip').textContent = state.draft.delivery
    ? `📅 ${DAY_HI[state.draft.delivery] || state.draft.delivery} · ${new Date(dueDateFrom(state.draft.delivery)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`
    : '📅 Delivery –';
  const earlier = c.sets.filter((s) => s.id !== state.draft.savedSetId).length;
  $('visitChip').textContent = earlier ? `${earlier} earlier visit${earlier > 1 ? 's' : ''}` : 'First visit';
  document.querySelectorAll('[data-garment]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.garment === garment)));

  // guide bar
  const filled = order.filter((f) => state.draft.values[f] && state.draft.values[f].status !== 'recalled').length;
  const next = state.pending ? state.pending.field : (state.selectedField || nextEmptyField());
  $('progressRing').style.strokeDashoffset = String(1 - filled / order.length);
  $('progressCount').textContent = `${filled}/${order.length}`;
  if (state.pending && state.pending.kind === 'choose') {
    $('guideNext').innerHTML = `<em>${FIELDS[state.pending.field].hi}</em>: ${state.pending.candidates.map((v) => speakHindi(v)).join(' या ')}?`;
    $('guideExample').textContent = 'Say the number you meant';
  } else if (next) {
    $('guideNext').innerHTML = `अब बोलिए: <em>${FIELDS[next].hi}</em>`;
    $('guideExample').textContent = `जैसे · e.g. “${FIELDS[next].hi} ${speakHindi(example(next, garment))}”`;
  } else {
    $('guideNext').innerHTML = '<em>सब नाप हो गए</em> · All done';
    $('guideExample').textContent = 'Say “delivery shukravar”, then “sunao” to review and “bhej do” to send';
  }

  // figure
  if (!state.figure || state.figure.garment !== garment) {
    state.figure = mountFigure($('figurePanel'), garment, order, (f) => openGuide(f));
  }
  state.figure.update(state.draft.values, next, state.pending ? state.pending.field : null);

  // tiles
  const extra = Object.keys(state.draft.values).filter((f) => !order.includes(f));
  const tiles = $('tiles');
  tiles.innerHTML = '';
  for (const f of [...order, ...extra]) {
    const v = state.draft.values[f];
    const prev = previousValue(f);
    const isPending = state.pending && state.pending.field === f;
    const status = isPending ? 'ask' : v ? v.status : '';
    const btn = document.createElement('button');
    btn.className = `tile ${status} ${f === next && !v ? 'next' : ''} ${popField === f ? 'pop' : ''}`;
    btn.dataset.tile = f;
    const note = v && v.status === 'recalled' ? 'last visit · पिछली बार'
      : v && prev !== null && v.value !== prev ? `was ${formatInches(prev)}″ · ${v.value > prev ? '▲' : '▼'} ${formatInches(Math.abs(v.value - prev))}″` : '';
    btn.innerHTML = `<span class="t-hi">${FIELDS[f].hi}</span><span class="t-en">${FIELDS[f].en}</span>
      <span class="t-val ${v ? '' : 'empty'}">${v ? `${formatInches(v.value)}″` : '—'}</span><span class="t-note">${note}</span>`;
    btn.addEventListener('click', () => { state.selectedField = f; renderMeasure(); openKeypad(); });
    tiles.appendChild(btn);
  }
  $('handsFreeCount').textContent = state.handsFree;
  $('tapCount').textContent = state.taps;
}

function renderMic() {
  const on = state.listening || state.recording || state.wisprLive;
  const btn = $('micBtn');
  btn.setAttribute('aria-pressed', String(on));
  btn.setAttribute('aria-label', on ? 'Stop listening' : 'Start listening');
  $('micLabel').textContent = state.recording || state.wisprLive ? 'रोकें' : on ? 'सुन रही हूँ' : 'बोलिए';
  $('engineDot').className = `dot ${on ? 'live' : engineReady() ? 'ready' : 'warn'}`;
  if (!on) btn.style.setProperty('--level', '0');
}

function engineReady() {
  if (isWispr()) return true;
  return store.settings.engine === 'sarvam' ? state.sarvam === 'ready' : mic.speechSupport.browser;
}

function renderEngine() {
  const voice = state.sarvam === 'ready' && store.settings.voice !== 'browser' ? 'natural voice' : (hasHindiVoice() ? 'Hindi voice' : 'basic voice');
  $('wisprWrap').hidden = !isWispr();
  if (isWispr()) setTimeout(focusWispr, 0);
  $('engineLabel').textContent = isWispr() ? `Wispr Flow · ${voice}` : store.settings.engine === 'sarvam'
    ? (state.sarvam === 'ready' ? `Sarvam · ${voice}` : 'Sarvam: key not set')
    : (mic.speechSupport.browser ? `${store.settings.lang} · ${voice}` : 'No speech: use Dictate');
  $('settingsNote').textContent = `Sarvam: ${state.sarvam}. Browser speech: ${mic.speechSupport.browser ? 'available' : 'not available here'}. Phone Hindi voice: ${hasHindiVoice() ? 'yes' : 'no'}.`;
  configureVoice({
    settings: store.settings,
    sarvamReady: state.sarvam === 'ready',
    hooks: { start: () => mic.pause(), end: () => mic.resume() },
  });
  renderMic();
}

setInterval(() => {
  if (!state.startedAt || state.view !== 'measure') return;
  const s = Math.round((Date.now() - state.startedAt) / 1000);
  $('timer').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}, 1000);

// ---------------- tutorial (4 voice steps) ----------------
const TUTORIAL = [
  { text: 'माइक दबाइए और बोलिए: “नया कस्टमर सीमा ब्लाउज” · Press the mic and say “naya customer Seema blouse”', done: (a) => a.type === 'newCustomer' },
  { text: 'अब नाप बोलिए: “सीना छत्तीस” · Now say a measurement: “seena chhattis”', done: (a) => a.type === 'set' },
  { text: 'गलती? बोलिए “गलत”, या अगला नाप “कमर साढ़े बत्तीस” · Made a mistake? Say “galat”, or the next one', done: (a) => a.type === 'undo' || a.type === 'set' },
  { text: 'सुनने के लिए बोलिए “सुनाओ”, फिर “हाँ” · Say “sunao” to hear everything, then “haan”', done: (a) => a.type === 'save' || a.type === 'yes' },
];
function startTutorial() {
  state.tutorial = 0;
  renderCoach();
  speak({ hi: 'चलिए सीखते हैं। माइक दबाइए और बोलिए, नया कस्टमर सीमा ब्लाउज', en: 'Press the mic and say naya customer Seema blouse' });
  toast('Tutorial: press the mic and follow the steps');
}
function tutorialHook(action) {
  if (state.tutorial === null) return;
  const step = TUTORIAL[state.tutorial];
  if (!step.done(action)) return;
  state.tutorial += 1;
  if (state.tutorial >= TUTORIAL.length) {
    state.tutorial = null;
    store.onboarded = true;
    persist();
    $('coach').hidden = true;
    toast('🎉 Tutorial complete · शाबाश!');
    return;
  }
  renderCoach();
}
function renderCoach() {
  const on = state.tutorial !== null;
  $('coach').hidden = !on;
  if (!on) return;
  $('coachSteps').innerHTML = TUTORIAL.map((_, i) => `<i class="${i <= state.tutorial ? 'on' : ''}"></i>`).join('');
  $('coachText').textContent = TUTORIAL[state.tutorial].text;
  if (state.view === 'home' && state.tutorial === 0) setFeedback(TUTORIAL[0].text);
}

// ---------------- captioned demo (sandboxed: never saves) ----------------
const DEMO = [
  ['naya customer Meena blouse', 'Start an order just by speaking'],
  ['seena chhabbis', 'Recogniser unsure between 26 and 36? It asks', [{ transcript: 'seena chhabbis', confidence: 0.6 }, { transcript: 'seena chhattis', confidence: 0.3 }]],
  ['chhattis', 'Answered by voice'],
  ['kamar battis aur aadha', 'Hindi fractions: “aur aadha” = +½'],
  ['kandha chalees', 'A 40″ shoulder is impossible: it offers the look-alike 14'],
  ['chaudah', 'Confirmed'],
  ['lambai pandrah, baju paune baais', '“paune” = −¼ → 21¾'],
  ['baju ghera gyarah, armhole sava solah', '“sava” = +¼ → 16¼'],
  ['gala aage saat, gala peeche aath', 'Front and back neck'],
  ['kamar nahi saadhe taintees', 'Corrections in natural speech'],
  ['delivery shukravar', 'Delivery day becomes a date'],
  ['bhej do', 'Saved with an order number; slip ready for WhatsApp'],
];
async function runDemo() {
  if (state.demo) return;
  if (state.listening) mic.stopListening();
  const snapshot = JSON.stringify(store);
  state.demo = true;
  $('demoCaption').hidden = false;
  try {
    for (const [line, caption, alts] of DEMO) {
      $('demoText').textContent = caption;
      // typewriter effect in the "heard" line, then hand the text to the real pipeline
      for (let k = 1; k <= line.length; k += 2) { $('interim').textContent = line.slice(0, k); await sleep(18); }
      $('interim').textContent = '';
      await handleSpeech(alts || [{ transcript: line, confidence: 0.9 }], 'voice');
      await sleep(900);
    }
    $('demoText').textContent = 'That was simulated input. Press the mic to try it with your voice.';
    await sleep(2600);
  } finally {
    closeSheet();
    state.demo = false;
    store = JSON.parse(snapshot);
    $('demoCaption').hidden = true;
    state.customerId = null;
    state.draft = null;
    state.pending = null;
    show('home');
  }
}

// ---------------- welcome animation ----------------
function animateWelcome() {
  const fig = mountFigure($('welcomeArt'), 'blouse', GARMENTS.blouse.fields, () => {});
  const values = {};
  let i = 0;
  const order = GARMENTS.blouse.fields;
  const tick = () => {
    if ($('consentView').hidden) return;
    if (i < order.length) {
      values[order[i]] = { value: EXAMPLE[order[i]], status: 'ok' };
      fig.update(values, order[i + 1] || null, null);
      i += 1;
      setTimeout(tick, 650);
    } else {
      setTimeout(() => { for (const k of Object.keys(values)) delete values[k]; i = 0; fig.update(values, order[0], null); setTimeout(tick, 900); }, 2400);
    }
  };
  fig.update(values, order[0], null);
  setTimeout(tick, 700);
}

// ---------------- settings ----------------
function openSettings() {
  $('shopName').value = store.shop.name;
  $('shopTailor').value = store.shop.tailor;
  $('shopPhone').value = store.shop.phone;
  $('langSelect').value = store.settings.lang;
  $('engineSelect').value = store.settings.engine;
  $('voiceSelect').value = store.settings.voice;
  $('echoToggle').checked = store.settings.echo;
  $('guidedToggle').checked = store.settings.guided;
  $('beepToggle').checked = store.settings.beep;
  $('settingsDialog').showModal();
}
function closeSettings() {
  store.shop = { name: $('shopName').value.trim(), tailor: $('shopTailor').value.trim(), phone: $('shopPhone').value.replace(/\D/g, '').slice(-10) };
  store.settings.lang = $('langSelect').value;
  store.settings.engine = $('engineSelect').value === 'sarvam' && state.sarvam !== 'ready' ? 'browser' : $('engineSelect').value;
  store.settings.voice = $('voiceSelect').value;
  store.settings.echo = $('echoToggle').checked;
  store.settings.guided = $('guidedToggle').checked;
  store.settings.beep = $('beepToggle').checked;
  persist();
  if (state.listening) { mic.stopListening(); state.listening = false; }
  renderEngine();
  if (state.view === 'home') renderHomeView();
}

function download(name, type, content) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ---------------- wiring ----------------
$('micBtn').addEventListener('click', toggleMic);
$('consentOk').addEventListener('click', () => {
  store.consent = true;
  persist();
  show('home');
  checkCardLink();
  if (!store.onboarded) setTimeout(() => toast('New here? Tap “How it works” for a 1-minute voice tutorial'), 600);
});
$('newCustomerBtn').addEventListener('click', openNewCustomer);
$('demoBtn').addEventListener('click', runDemo);
$('tutorialBtn').addEventListener('click', startTutorial);
$('scanBtn').addEventListener('click', openScan);
window.addEventListener('hashchange', checkCardLink);
$('coachSkip').addEventListener('click', () => { state.tutorial = null; renderCoach(); });
$('search').addEventListener('input', (e) => { state.query = e.target.value; renderHomeView(); });
$('backHome').addEventListener('click', () => { if (state.listening) toggleMic(); stopSpeaking(); state.customerId = null; state.draft = null; state.pending = null; show('home'); });
$('recallBtn').addEventListener('click', () => { state.taps += 1; recallLast(); });
$('reviewBtn').addEventListener('click', () => { state.taps += 1; openReview(); });
$('sendBtn').addEventListener('click', () => { state.taps += 1; sendSlip(); });
$('keypadBtn').addEventListener('click', openKeypad);
$('dictateBtn').addEventListener('click', openDictate);
document.querySelector('.heard').addEventListener('click', () => { if ($('sheet').hidden && !state.demo) openDictate(); });
document.querySelectorAll('[data-garment]').forEach((b) => b.addEventListener('click', () => {
  ensureDraft();
  state.draft.garment = b.dataset.garment;
  state.selectedField = nextEmptyField();
  renderMeasure();
}));
$('sheet').addEventListener('click', (e) => { if (e.target === $('sheet') && (!state.pending || state.pending.kind === 'review')) { closeSheet(); state.pending = null; } });
$('settingsBtn').addEventListener('click', openSettings);
$('settingsDialog').addEventListener('close', closeSettings);
$('wipeBtn').addEventListener('click', () => {
  if (!confirm('Delete all customers and measurements from this phone? This cannot be undone.')) return;
  store = freshStore({ consent: true, onboarded: store.onboarded, settings: store.settings, shop: store.shop });
  persist();
  $('settingsDialog').close();
  show('home');
});
$('backupBtn').addEventListener('click', () => download(`naap-bol-backup-${new Date().toISOString().slice(0, 10)}.json`, 'application/json', exportBackup(store)));
$('restoreInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    store = importBackup(await file.text());
    persist();
    toast(`✓ Restored ${store.customers.length} customers`);
    $('settingsDialog').close();
    show('home');
  } catch (err) { toast(`✗ ${err.message}`); }
  e.target.value = '';
});
$('exportBtn').addEventListener('click', () => {
  const fields = Object.keys(FIELDS);
  const rows = [['order', 'customer', 'garment', 'date', 'due', ...fields, 'hands_free', 'taps', 'seconds']];
  for (const c of store.customers) for (const s of c.sets) {
    rows.push([formatOrderNo(s.orderNo), c.name, s.garment, s.date, s.dueDate || '', ...fields.map((f) => s.values[f] ?? ''), s.stats?.handsFree ?? '', s.stats?.taps ?? '', s.stats?.seconds ?? '']);
  }
  download('naap-bol-orders.csv', 'text/csv', rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n'));
});
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(document.activeElement.tagName) && $('sheet').hidden && !$('settingsDialog').open) {
    e.preventDefault();
    toggleMic();
  }
  if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName) && $('sheet').hidden) {
    e.preventDefault();
    openDictate();
  }
  if (e.key === 'Escape' && !$('sheet').hidden) { closeSheet(); if (state.pending && state.pending.kind === 'review') state.pending = null; }
});
if (window.speechSynthesis) speechSynthesis.onvoiceschanged = () => renderEngine();

async function init() {
  try {
    const res = await fetch('api/config');
    state.sarvam = (await res.json()).sarvam;
  } catch { state.sarvam = 'key not set'; }
  if (store.settings.engine === 'sarvam' && state.sarvam !== 'ready') store.settings.engine = 'browser';
  // "?engine=wispr" opens straight into Wispr Flow mode (handy for demos and the bench).
  const wanted = new URLSearchParams(location.search).get('engine');
  if (['wispr', 'browser'].includes(wanted)) { store.settings.engine = wanted; persist(); }
  renderEngine();
  if (store.consent) { show('home'); checkCardLink(); } else { show('consent'); animateWelcome(); }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
init();
