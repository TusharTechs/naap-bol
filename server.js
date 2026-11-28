// Naap Bol server: serves the PWA and the shared parser, plus one optional
// speech-to-text proxy. No npm dependencies; Node 20+ built-ins only.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const SARVAM_KEY = (process.env.SARVAM_API_KEY || '').trim();
const SARVAM_ENABLED = SARVAM_KEY.length > 0 && !SARVAM_KEY.startsWith('your-');
const MAX_AUDIO_BYTES = 5 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

// Strict by default: only this origin's scripts, styles, fonts and API. Microphone
// (the product) and camera (Naap Card scanning) are allowed for this origin only.
const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
    "media-src 'self' blob:", "font-src 'self'", "connect-src 'self'", "worker-src 'self'",
    "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'",
  ].join('; '),
  'Permissions-Policy': 'microphone=(self), camera=(self), geolocation=()',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
};

// Map URL prefixes to folders. Everything else is a 404.
const MOUNTS = [
  ['/shared/', resolve(ROOT, 'shared')],
  ['/', resolve(ROOT, 'public')],
];

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(body));
}

async function serveStatic(req, res, pathname) {
  for (const [prefix, dir] of MOUNTS) {
    if (!pathname.startsWith(prefix)) continue;
    let rel = decodeURIComponent(pathname.slice(prefix.length)) || 'index.html';
    if (rel.endsWith('/')) rel += 'index.html';
    const file = normalize(join(dir, rel));
    if (!file.startsWith(dir)) break; // path traversal attempt
    try {
      const info = await stat(file);
      if (!info.isFile()) break;
      const data = await readFile(file);
      res.writeHead(200, {
        'Content-Type': MIME[extname(file)] || 'application/octet-stream',
        'Cache-Control': extname(file) === '.woff2' ? 'public, max-age=31536000, immutable' : 'no-cache',
        ...SECURITY_HEADERS,
      });
      res.end(req.method === 'HEAD' ? undefined : data);
      return;
    } catch {
      break;
    }
  }
  res.writeHead(404, { 'Content-Type': MIME['.txt'] });
  res.end('Not found');
}

function readBody(req, limit) {
  return new Promise((resolveBody, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('Audio too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolveBody(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// Optional: forward one recorded clip to Sarvam speech-to-text.
// Without SARVAM_API_KEY this answers "key not set" and the app keeps using
// the browser's speech recognition.
async function transcribe(req, res) {
  if (!SARVAM_ENABLED) {
    sendJson(res, 503, { error: 'key not set', provider: 'sarvam' });
    return;
  }
  try {
    const audio = await readBody(req, MAX_AUDIO_BYTES);
    if (audio.length === 0) {
      sendJson(res, 400, { error: 'empty audio' });
      return;
    }
    const type = (req.headers['content-type'] || 'audio/webm').split(';')[0];
    const ext = type.includes('wav') ? 'wav' : type.includes('ogg') ? 'ogg' : 'webm';
    const form = new FormData();
    form.append('file', new Blob([audio], { type }), `clip.${ext}`);
    form.append('model', process.env.SARVAM_MODEL || 'saarika:v2.5');
    form.append('language_code', 'hi-IN');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const upstream = await fetch('https://api.sarvam.ai/speech-to-text', {
      method: 'POST',
      headers: { 'api-subscription-key': SARVAM_KEY },
      body: form,
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      sendJson(res, 502, { error: 'speech provider error', status: upstream.status });
      return;
    }
    sendJson(res, 200, { transcript: payload.transcript || '', provider: 'sarvam' });
  } catch (err) {
    const timedOut = err && err.name === 'AbortError';
    sendJson(res, timedOut ? 504 : 500, { error: timedOut ? 'speech provider timeout' : 'transcription failed' });
  }
}

// Optional: natural Hindi voice for the read-back (Sarvam text-to-speech).
// Tailors hear the same few phrases all day ("कमर, साढ़े बत्तीस"), so answers are
// cached in memory: repeat phrases cost nothing and play instantly.
const ttsCache = new Map();
const TTS_CACHE_MAX = 400;

async function speak(req, res) {
  if (!SARVAM_ENABLED) {
    sendJson(res, 503, { error: 'key not set', provider: 'sarvam' });
    return;
  }
  try {
    const body = JSON.parse((await readBody(req, 4096)).toString('utf8') || '{}');
    const text = String(body.text || '').trim().slice(0, 300);
    if (!text) {
      sendJson(res, 400, { error: 'empty text' });
      return;
    }
    let wav = ttsCache.get(text);
    if (!wav) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const payload = {
        text,
        target_language_code: 'hi-IN',
        model: process.env.SARVAM_TTS_MODEL || 'bulbul:v3',
        ...(process.env.SARVAM_TTS_SPEAKER ? { speaker: process.env.SARVAM_TTS_SPEAKER } : {}),
      };
      const upstream = await fetch('https://api.sarvam.ai/text-to-speech', {
        method: 'POST',
        headers: { 'api-subscription-key': SARVAM_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));
      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok || !Array.isArray(data.audios) || !data.audios[0]) {
        sendJson(res, 502, { error: 'voice provider error', status: upstream.status });
        return;
      }
      wav = Buffer.from(data.audios[0], 'base64');
      if (ttsCache.size >= TTS_CACHE_MAX) ttsCache.delete(ttsCache.keys().next().value);
      ttsCache.set(text, wav);
    }
    res.writeHead(200, { 'Content-Type': 'audio/wav', 'Cache-Control': 'private, max-age=86400' });
    res.end(wav);
  } catch (err) {
    const timedOut = err && err.name === 'AbortError';
    sendJson(res, timedOut ? 504 : 500, { error: timedOut ? 'voice provider timeout' : 'speech synthesis failed' });
  }
}

const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname === '/api/health') return sendJson(res, 200, { ok: true });
  if (pathname === '/api/config') {
    return sendJson(res, 200, { sarvam: SARVAM_ENABLED ? 'ready' : 'key not set' });
  }
  if (pathname === '/api/transcribe' && req.method === 'POST') return transcribe(req, res);
  if (pathname === '/api/speak' && req.method === 'POST') return speak(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405);
    res.end();
    return;
  }
  return serveStatic(req, res, pathname);
});

server.listen(PORT, () => {
  console.log(`Naap Bol running on http://localhost:${PORT}`);
  console.log(`Sarvam speech-to-text: ${SARVAM_ENABLED ? 'enabled' : 'key not set (browser speech only)'}`);
});
