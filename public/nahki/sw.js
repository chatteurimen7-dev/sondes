// NAHKI — fonctionnement hors connexion.
// 1. À l'installation : l'application (pages, scripts, logo, audios de la V1).
// 2. Ensuite, en arrière-plan : tous les audios des parcours et le modèle de reconnaissance vocale.
// Tout ce qui est demandé en ligne est aussi gardé en cache pour la fois suivante.
const cacheName = 'nahki-v2.9'; // à changer à chaque nouvelle version pour que les téléphones se mettent à jour
const shell = ['./', 'index.html', 'sondes.css', 'parcours.js', 'icons.js', 'curriculum.js', 'lesson-builder.js', 'audio-library.json',
  'oral/vosk.js', 'oral/speech-check.js', 'oral/voice-recorder.js',
  'imen.html', 'son.html', 'ma-vie.html', 'cartes.html', 'audio/tn-auto/index.json', 'vocab-photos.json', 'credits.html', 'traductions.json', 'voix-derja.html', 'suivi.html', 'seance.html', 'preparation.html', 'style.css', 'manifest.webmanifest',
  'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'photos/0.jpg', 'photos/3.jpg', 'player.js', 'prep.js', 'core.js', 'shared.js', 'catalog.json', 'assets/logo-nahki.png', 'audio/fx/bravo.mp3', 'audio/fx/oups.mp3'];

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(cacheName);
  await cache.addAll(shell);
  const catalog = await (await fetch('catalog.json')).json();
  await cache.addAll([...Object.keys(catalog).map(k => 'audio/' + k + '.mp3'), ...Array.from({ length: 6 }, (_, i) => 'photos/' + i + '.jpg')]);
  await self.skipWaiting();
})()));

self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== cacheName && k.startsWith('nahki')) await caches.delete(k);
  await self.clients.claim();
})()));

// Téléchargement complet pour le hors connexion, à la demande de la page.
async function warm(client) {
  const cache = await caches.open(cacheName);
  const lib = await (await fetch('audio-library.json')).json();
  let pics = [];
  try { pics = Object.values((await (await fetch('vocab-photos.json')).json()).photos).map(p => p.file); } catch (e) {}
  let tnAuto = [];
  try { tnAuto = Object.keys((await (await fetch('audio/tn-auto/index.json')).json()).files).map(k => 'audio/tn-auto/' + k + '.mp3'); } catch (e) {}
  let words = [];
  try { words = Object.values((await (await fetch('traductions.json')).json()).words).map(w => w.file); } catch (e) {}
  const files = [...new Set(Object.values(lib.items).map(e => e.file).concat(pics, tnAuto, words))].concat(['oral/models/vosk-model-small-fr-0.22.tar.gz']);
  let done = 0, missing = [];
  for (const f of files) {
    if (!(await cache.match(f))) {
      try { const r = await fetch(f); if (r.ok) await cache.put(f, r); else missing.push(f); } catch (e) { missing.push(f); }
    }
    done++;
    if (client && done % 50 === 0) client.postMessage({ type: 'warm-progress', done, total: files.length });
  }
  if (client) client.postMessage({ type: 'warm-done', total: files.length, missing: missing.length });
}
self.addEventListener('message', event => { if (event.data && event.data.type === 'warm') event.waitUntil(warm(event.source)); });

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.searchParams.has('ping')) return; // test « le serveur NAHKI tourne-t-il ? » : jamais servi par le cache
  // Pages, scripts, styles et listes : d'abord le serveur NAHKI (toujours la dernière version),
  // la copie gardée seulement s'il ne répond pas. Une nouvelle version s'affiche ainsi dès la première ouverture.
  const code = url.pathname.endsWith('/') || /\.(html|js|css|json|webmanifest)$/.test(url.pathname);
  if (code) event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    try {
      const res = await Promise.race([fetch(event.request, { cache: 'no-store' }), new Promise((_, no) => setTimeout(() => no(new Error('lent')), 3000))]);
      if (res.ok && res.status === 200) { cache.put(event.request, res.clone()); return res; }
    } catch (e) {}
    const hit = await cache.match(event.request, { ignoreSearch: true });
    return hit || fetch(event.request);
  })());
  else event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const hit = await cache.match(event.request, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(event.request);
    if (res.ok && res.status === 200) cache.put(event.request, res.clone());
    return res;
  })());
});
