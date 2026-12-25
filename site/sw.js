// Offline cache for the app shell, so the map still opens with weak signal in the tunnels.
// Satellite tiles are not cached here; they come from Esri on each visit (with normal browser caching).
const CACHE = 'usask-tunnels-v9';
const SHELL = ['./', 'index.html', 'css/app.css', 'data.json', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/usask-crest.svg', 'icons/usask-wordmark.svg', 'icons/usask-wordmark-white.svg', 'icons/sheaf.svg', 'icons/usask-logotype-white.svg', 'about.html', 'css/about.css',
  'js/main.js', 'js/geo.js', 'js/textures.js', 'js/network.js', 'js/corridors.js', 'js/imagery.js', 'js/locate.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.hostname.endsWith('arcgisonline.com')) return;
  const mine = u.origin === location.origin, lib = u.hostname === 'cdn.jsdelivr.net' || u.hostname.endsWith('gstatic.com') || u.hostname === 'fonts.googleapis.com';
  if (!mine && !lib) return;
  // network first for our own files (so updates show), cache first for pinned libraries
  e.respondWith(mine
    ? fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request))
    : caches.match(e.request).then(hit => hit || fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; })));
});
