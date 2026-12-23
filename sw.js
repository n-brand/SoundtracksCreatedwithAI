// Service Worker: App-Shell vorab cachen, songs.json "network first", Audio bei Bedarf cachen.
// Bei Aenderungen an Dateien hier CACHE hochzaehlen.
const CACHE = 'sca-v4';
const SHELL = ['./', 'index.html', 'style.css', 'js/app.js', 'js/synth.js', 'js/klavier.js', 'songs.json', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // Audio-Dateien (Range-Requests) nicht abfangen, der Browser streamt sie selbst
  if (req.headers.has('range')) return;
  const isData = req.url.endsWith('songs.json');
  e.respondWith(isData
    ? fetch(req).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)); return r; }).catch(() => caches.match(req))
    : caches.match(req).then(hit => hit || fetch(req).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)); } return r; })));
});
