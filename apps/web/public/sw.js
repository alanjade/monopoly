// Offline support. On install, every page and the files it needs are saved; with no internet they are served from there.
// Online rooms are not touched: they need the network.
const VERSION = new URL(self.location.href).searchParams.get('v') || 'dev';
const CACHE = `lagos-${VERSION}`;

// Every screen in app/ (test/offline.test.ts fails if one is missing).
const PAGES = [
  '/', '/access', '/ayo', '/draughts', '/host', '/join', '/language', '/ludo', '/online', '/play', '/privacy', '/profile',
  '/room', '/rules', '/settings', '/setup', '/signin', '/snakes', '/tictactoe', '/tournament', '/tutorial', '/tycoon', '/whot',
];
const EXTRAS = ['/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png'];

/** The build files (scripts, styles, fonts) a page or stylesheet names. */
function filesIn(text) {
  const out = new Set();
  for (const m of text.matchAll(/static\/(?:chunks|css|media)\/[^"'\\\s)?#]+\.(?:js|css|woff2)/g)) out.add(`/_next/${m[0]}`);
  for (const m of text.matchAll(/url\(\.\.\/media\/([^)"'?#]+)/g)) out.add(`/_next/static/media/${m[1]}`);
  return out;
}

async function save(cache, url) {
  const res = await fetch(url, { cache: 'reload' });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  await cache.put(url, res.clone());
  return res;
}

async function precache() {
  const cache = await caches.open(CACHE);
  const files = new Set();
  await Promise.all(PAGES.map(async (p) => { for (const f of filesIn(await (await save(cache, p)).text())) files.add(f); }));
  // Stylesheets name the fonts, so they are read before the rest.
  const css = [...files].filter((f) => f.endsWith('.css'));
  await Promise.all(css.map(async (f) => { for (const g of filesIn(await (await save(cache, f)).text())) files.add(g); }));
  await Promise.all([...files].filter((f) => !f.endsWith('.css')).concat(EXTRAS).map((f) => save(cache, f)));
}

self.addEventListener('install', (e) => e.waitUntil(precache()));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('lagos-') && key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));

/** Network first, so an online player gets the latest page; the saved one after 4 seconds or with no connection. */
async function page(request, path) {
  const saved = await (await caches.open(CACHE)).match(path);
  if (!saved) return fetch(request);
  let timer;
  const slow = new Promise((resolve) => { timer = setTimeout(() => resolve(saved.clone()), 4000); });
  try { return await Promise.race([fetch(request), slow]); } catch { return saved; } finally { clearTimeout(timer); }
}

/** Build files have the content's hash in their name, so a saved copy is never out of date. */
async function file(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request, { ignoreVary: true });
  if (saved) return saved;
  const res = await fetch(request);
  if (res.ok) await cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    if (PAGES.includes(url.pathname)) e.respondWith(page(request, url.pathname));
  } else if (url.pathname.startsWith('/_next/static/') || EXTRAS.includes(url.pathname)) {
    e.respondWith(file(request));
  }
});
