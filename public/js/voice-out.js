// Everything the tailor hears or feels: beep, vibration, and the Hindi read-back.
// Voice order of preference: Sarvam natural Hindi voice (when the server has a key),
// then the phone's own Hindi voice, then Indian English. Never blocks the next value.

let audioCtx = null;
let settings = { echo: true, beep: true, voice: 'auto' };
let sarvamReady = false;
let hooks = { start: () => {}, end: () => {} };
const clipCache = new Map(); // text -> object URL
let currentAudio = null;

export function configureVoice(opts) {
  settings = { ...settings, ...opts.settings };
  sarvamReady = opts.sarvamReady ?? sarvamReady;
  hooks = { ...hooks, ...(opts.hooks || {}) };
}

export function beep(freq = 880, ms = 90) {
  if (!settings.beep) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, audioCtx.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + ms / 1000);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + ms / 1000 + 0.02);
  } catch { /* audio unavailable */ }
}

/** Two rising notes for "saved", one low note for "please check". */
export const chime = {
  ok: () => { beep(880, 80); setTimeout(() => beep(1175, 90), 90); },
  ask: () => beep(520, 160),
  bad: () => beep(300, 220),
};

export function buzz(pattern = 18) {
  if (!settings.beep) return;
  // Browsers only allow vibration after the user has touched the page.
  const active = !navigator.userActivation || navigator.userActivation.hasBeenActive;
  try { if (navigator.vibrate && active) navigator.vibrate(pattern); } catch { /* ignore */ }
}

function pickVoice(lang) {
  const voices = window.speechSynthesis ? speechSynthesis.getVoices() : [];
  return voices.find((v) => v.lang === lang) || voices.find((v) => v.lang && v.lang.replace('_', '-').startsWith(lang.slice(0, 2))) || null;
}

export function hasHindiVoice() {
  return Boolean(pickVoice('hi-IN'));
}

export function voiceMode() {
  if (settings.voice === 'browser') return 'browser';
  if (settings.voice === 'natural') return sarvamReady ? 'sarvam' : 'browser';
  return sarvamReady ? 'sarvam' : 'browser'; // auto
}

async function sarvamClip(text) {
  if (clipCache.has(text)) return clipCache.get(text);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  const res = await fetch('/api/speak', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
    signal: controller.signal,
  }).finally(() => clearTimeout(timer));
  if (!res.ok) throw new Error('voice unavailable');
  const url = URL.createObjectURL(await res.blob());
  clipCache.set(text, url);
  return url;
}

/** Fetch phrases in the background so they play instantly later. */
export function prefetch(texts) {
  if (voiceMode() !== 'sarvam' || !settings.echo) return;
  for (const t of texts) if (!clipCache.has(t)) sarvamClip(t).catch(() => {});
}

function playUrl(url) {
  return new Promise((resolve) => {
    const audio = new Audio(url);
    currentAudio = audio;
    const done = () => { if (currentAudio === audio) currentAudio = null; resolve(); };
    audio.onended = done;
    audio.onerror = done;
    audio.play().catch(done);
    setTimeout(done, 8000);
  });
}

function speakBrowser(hindi, english) {
  return new Promise((resolve) => {
    if (!window.speechSynthesis) { resolve(); return; }
    const hiVoice = pickVoice('hi-IN');
    const u = new SpeechSynthesisUtterance(hiVoice || !english ? hindi : english);
    u.voice = hiVoice || pickVoice('en-IN');
    u.lang = hiVoice ? 'hi-IN' : 'en-IN';
    u.rate = 1.05;
    let finished = false;
    const finish = () => { if (!finished) { finished = true; resolve(); } };
    u.onend = finish;
    u.onerror = finish;
    setTimeout(finish, 1200 + u.text.length * 90); // some browsers never fire onend
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  });
}

/**
 * Speak one or more Hindi phrases (each with an English fallback) in order.
 * Recognition is paused while speaking so the app never hears itself.
 */
export async function say(parts) {
  const list = (Array.isArray(parts) ? parts : [parts]).filter((p) => p && p.hi);
  if (!settings.echo || list.length === 0) return;
  hooks.start();
  try {
    for (const p of list) {
      if (voiceMode() === 'sarvam') {
        try {
          await playUrl(await sarvamClip(p.hi));
          continue;
        } catch { /* fall back to the phone's voice */ }
      }
      await speakBrowser(p.hi, p.en);
    }
  } finally {
    hooks.end();
  }
}

export function stopSpeaking() {
  try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch { /* ignore */ }
  if (currentAudio) { currentAudio.pause(); currentAudio = null; }
}
