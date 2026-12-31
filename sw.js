'use strict';
// Faz o Painel abrir como aplicativo, também sem internet.
// Sempre tenta a versão nova primeiro; usa a cópia guardada se a rede falhar ou demorar mais de 3 s.
// Só cuida dos arquivos do próprio site: capas e consultas de livros passam direto.
const CACHE = 'painel-v1', RAIZ = new URL('./', self.location).href;
// Carregados só quando precisa, por isso não aparecem no index.html.
const EXTRAS = ['vendor/zxing-reader.js', 'vendor/jsQR.js', 'vendor/unrar.js', 'vendor/pdf-leitor.js', 'js/estoque-worker.js', 'js/estoque-parse.js', 'manifest.webmanifest', 'icons/icone-192.png', 'fontes/figtree.woff2', 'dados/localizacoes-base.json'];

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE), r = await fetch(RAIZ, {cache: 'no-cache'});
  if (!r.ok) throw new Error('página ' + r.status);
  const html = await r.clone().text();
  const arqs = [...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="((?:js|css|vendor|icons)\/[^"]+)"/g)].map(m => m[1]);
  await c.addAll([...new Set([...arqs, ...EXTRAS])]);
  await c.put(RAIZ, r);
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('painel-') && k !== CACHE) await caches.delete(k);
})()));

async function guardar(chave, r) {
  const c = await caches.open(CACHE), novo = new URL(chave);
  await c.put(chave, r);
  // tira a cópia da versão anterior do mesmo arquivo (?v= diferente)
  if (novo.search) for (const k of await c.keys()) { const u = new URL(k.url); if (u.pathname === novo.pathname && u.search !== novo.search) await c.delete(k); }
}

self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url);
  if (q.method !== 'GET' || !q.url.startsWith(RAIZ) || q.headers.has('range')) return;
  const pagina = q.mode === 'navigate';
  if (pagina && u.pathname !== new URL(RAIZ).pathname && !u.pathname.endsWith('/index.html')) return;
  const chave = pagina ? RAIZ : u.href;
  const rede = fetch(q).then(r => { if (r.ok && r.type === 'basic') e.waitUntil(guardar(chave, r.clone()).catch(() => {})); return r; });
  e.waitUntil(rede.catch(() => {}));
  e.respondWith((async () => {
    const guardado = await caches.match(chave);
    if (!guardado) return rede.catch(async er => { const x = await caches.match(chave, {ignoreSearch: true}); if (x) return x; throw er; });
    let t;
    const demora = new Promise(ok => { t = setTimeout(() => ok(guardado), 3000); });
    try { const r = await Promise.race([rede, demora]); return r.status >= 500 ? guardado : r; } catch (er) { return guardado; } finally { clearTimeout(t); }
  })());
});
