// Rede primeiro, cópia local quando estiver sem internet.
const CACHE = 'torres-10';
const ARQUIVOS = ['./', 'index.html', 'estilo.css', 'entrada.js', 'app.js', 'torre.js', 'protocolo.js', 'efeitos.js', 'previa.js', 'cenas.js', 'sequencia.js', 'icone.svg', 'manifest.webmanifest'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS.map((a) => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('torres-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  // Versão nova: recarrega as abas abertas, o que também solta as torres.
  .then(() => self.clients.matchAll({ type: 'window' })).then((cs) => { cs.forEach((c) => c.navigate(c.url)); })));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => {
    if (r.ok) { const copia = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copia))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
