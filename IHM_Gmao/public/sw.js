/* Service worker AMDEC : garde les pages de l'application pour les ouvrir sans réseau.
 * Les DONNÉES (ordres de travail, etc.) sont gardées par l'application dans IndexedDB (lib/offline.ts).
 * Stratégie : réseau d'abord (toujours à jour), copie locale si le réseau est absent ou trop lent. */
const CACHE = "gmao-pages-v1";
const SLOW_MS = 4000;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("gmao-pages-") && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;                     // l'API (autre port) est gérée par l'application
  if (url.pathname.startsWith("/api/")) return;                        // l'API : gérée par l'application (IndexedDB)
  if (url.pathname === "/sw.js" || url.pathname.startsWith("/_next/webpack-hmr")) return;
  if (url.searchParams.has("_rsc") || req.headers.get("RSC")) return;  // navigation interne de Next : repli automatique
  e.respondWith(handle(e, req, url));
});

async function handle(e, req, url) {
  const cache = await caches.open(CACHE);
  const cached = await lookup(cache, req, url);
  const net = fetch(req).then(async (res) => { await store(cache, req, res); return res; });
  e.waitUntil(net.catch(() => {}));
  if (!cached) {
    try { return await net; } catch { return fallback(req); }
  }
  const slow = new Promise((resolve) => setTimeout(() => resolve(cached), SLOW_MS));
  return Promise.race([net.catch(() => cached), slow]);
}

async function lookup(cache, req, url) {
  const hit = await cache.match(req, { ignoreVary: true });
  if (hit) return hit;
  // fichiers de build : le paramètre ?v=... change à chaque rechargement du serveur de développement
  if (url.pathname.startsWith("/_next/static/")) return cache.match(req, { ignoreVary: true, ignoreSearch: true });
  return undefined;
}

async function store(cache, req, res) {
  if (!res.ok || res.type !== "basic" || res.redirected) return;
  await cache.put(req, res.clone());
  if ((res.headers.get("content-type") || "").includes("text/html")) {
    // une page gardée est inutile sans ses scripts et ses styles : on les garde aussi
    const html = await res.clone().text();
    const found = new Set();
    for (const m of html.matchAll(/\/_next\/static\/[^"'\s\\)<>]+/g)) found.add(m[0]);
    // fichiers cités dans les données de la page (ex. le script propre à /ordres/[id])
    for (const m of html.matchAll(/static\/(?:chunks|css)\/[^"'\s\\<>]+/g)) found.add("/_next/" + m[0]);
    const urls = [...found].map((u) => u.replace(/\[/g, "%5B").replace(/\]/g, "%5D")); // le navigateur encode [id] en %5Bid%5D
    await Promise.all(urls.map(async (u) => {
      try {
        if (await cache.match(u, { ignoreVary: true })) return;
        const r = await fetch(u);
        if (r.ok) await cache.put(u, r);
      } catch { /* sera gardé à la prochaine visite */ }
    }));
  }
}

function fallback(req) {
  if (req.mode !== "navigate") return Response.error();
  return new Response(
    `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Hors ligne</title><body style="font-family:system-ui;margin:0;padding:24px;background:#F3F4F1;color:#1E2A32">
<h1 style="font-size:22px">Page indisponible hors ligne</h1>
<p>Cette page n'a pas été préparée. Revenez à la liste de vos ordres de travail : ceux de la dernière synchronisation restent consultables.</p>
<p><a href="/ordres" style="display:inline-block;padding:12px 16px;background:#C2410C;color:#fff;border-radius:6px;text-decoration:none">Mes ordres de travail</a></p></body></html>`,
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
}
