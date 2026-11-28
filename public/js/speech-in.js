// Microphone in: browser speech recognition (default, no key) or a Sarvam clip,
// plus a live input-level signal for the mic ring and a screen wake lock while
// measuring (the tailor's hands are on the tape, not on the phone).

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const isMobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);

export const speechSupport = {
  browser: Boolean(Recognition),
  recorder: Boolean(navigator.mediaDevices && window.MediaRecorder),
  mobile: isMobile,
};

let recognizer = null;
let listening = false;
let paused = false;
let handlers = {};
let wakeLock = null;
let meter = null;

export function onSpeech(h) {
  handlers = { ...handlers, ...h };
}

async function holdScreenOn() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch { /* not supported or denied */ }
}
function releaseScreen() {
  if (wakeLock) wakeLock.release().catch(() => {});
  wakeLock = null;
}

// Input level for the ring around the mic. Desktop only: on Android a second
// microphone stream can stop the system speech recogniser.
async function startMeter() {
  if (isMobile || !navigator.mediaDevices) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    src.connect(analyser);
    const buf = new Uint8Array(analyser.fftSize);
    let raf = 0;
    const tick = () => {
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i += 1) {
        const v = (buf[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / buf.length);
      if (handlers.level) handlers.level(Math.min(1, rms * 4));
      raf = requestAnimationFrame(tick);
    };
    tick();
    meter = { stop: () => { cancelAnimationFrame(raf); stream.getTracks().forEach((t) => t.stop()); ctx.close(); } };
  } catch { meter = null; }
}
function stopMeter() {
  if (meter) meter.stop();
  meter = null;
  if (handlers.level) handlers.level(0);
}

function build(lang) {
  const r = new Recognition();
  r.lang = lang;
  r.continuous = true;
  r.interimResults = true;
  r.maxAlternatives = 5;
  r.onresult = (event) => {
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      if (!result.isFinal) {
        if (handlers.interim) handlers.interim(result[0].transcript);
        continue;
      }
      const alts = [];
      for (let k = 0; k < result.length; k += 1) alts.push({ transcript: result[k].transcript, confidence: result[k].confidence });
      if (handlers.final) handlers.final(alts);
    }
  };
  r.onspeechstart = () => handlers.level && isMobile && handlers.level(0.6);
  r.onspeechend = () => handlers.level && isMobile && handlers.level(0);
  r.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      if (handlers.error) handlers.error('blocked');
      stopListening();
    } else if (e.error === 'network') {
      if (handlers.error) handlers.error('network');
    }
  };
  r.onend = () => {
    if (listening && !paused) {
      try { r.start(); } catch { /* already started */ }
    }
  };
  return r;
}

export function isListening() {
  return listening;
}

export async function startListening(lang = 'hi-IN') {
  if (!Recognition) return false;
  recognizer = build(lang);
  listening = true;
  paused = false;
  try { recognizer.start(); } catch { /* ignore */ }
  holdScreenOn();
  startMeter();
  return true;
}

export function stopListening() {
  listening = false;
  if (recognizer) {
    try { recognizer.stop(); } catch { /* ignore */ }
  }
  stopMeter();
  releaseScreen();
  if (handlers.state) handlers.state(false);
}

export function pause() {
  if (!recognizer || !listening) return;
  paused = true;
  try { recognizer.abort(); } catch { /* ignore */ }
}

export function resume() {
  if (!recognizer || !listening) return;
  setTimeout(() => {
    paused = false;
    try { recognizer.start(); } catch { /* already running */ }
  }, 220);
}

// ---- Sarvam: record one clip, send it to the server, get a transcript ----
let recorder = null;
export async function recordClip() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { noiseSuppression: true, echoCancellation: true } });
  recorder = new MediaRecorder(stream);
  const chunks = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise((resolve) => {
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
    };
  });
  recorder.start();
  holdScreenOn();
  return done;
}

export function stopClip() {
  if (recorder && recorder.state === 'recording') recorder.stop();
  releaseScreen();
}

export async function transcribeClip(blob) {
  const res = await fetch('/api/transcribe', { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'transcription failed');
  return data.transcript || '';
}
