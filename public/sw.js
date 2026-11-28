// App-shell cache so the measurement book opens without network.
// Speech recognition still needs a connection; the keypad and saved data work offline.
const CACHE = 'naapbol-v9';
const SHELL = ['./', './index.html', './styles.css', './manifest.webmanifest', './icon.svg',
  './js/app.js', './js/store.js', './js/voice-out.js', './js/speech-in.js', './js/figure.js', './js/slip.js', './js/dashboard.js',
  './shared/numbers.js', './shared/fields.js', './shared/parser.js', './shared/validate.js', './shared/bench-script.js',
  './bench.html', './bench.js', './shared/card.js', './vendor/qrcode.min.js',
  './fonts/baloo2-600-devanagari.woff2', './fonts/baloo2-600-latin.woff2', './fonts/baloo2-800-devanagari.woff2', './fonts/baloo2-800-latin.woff2', './fonts/fonts.css', './fonts/mukta-400-devanagari.woff2', './fonts/mukta-400-latin.woff2', './fonts/mukta-500-devanagari.woff2', './fonts/mukta-500-latin.woff2', './fonts/mukta-700-devanagari.woff2', './fonts/mukta-700-latin.woff2', './fonts/mukta-800-devanagari.woff2', './fonts/mukta-800-latin.woff2'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.pathname.includes('/api/')) return;
  // Network first (fresh code while online), cache as fallback (offline).
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(event.request, copy));
        return res;
      })
      .catch(() => caches.match(event.request).then((hit) => hit || caches.match('./index.html'))),
  );
});
