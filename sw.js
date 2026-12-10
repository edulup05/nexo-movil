/*
 * Nexo en el móvil · «service worker».
 * Guarda la app (no las notas: esas viven en la base de datos del móvil) para que abra también sin conexión.
 * - La página: primero la red, para tener siempre la última versión; si tarda o no hay conexión, la guardada.
 * - El resto de la app (código, estilos, letras, iconos): lo guardado y, si falta, de la red.
 * - Lo que no es de la app (Supabase…) no pasa por aquí.
 * Si se cambia este archivo, subir la versión de CACHE.
 */
const CACHE = 'nexo-app-1';
const SHELL = ['./', 'manifest.webmanifest', 'icono-192.png', 'icono-512.png', 'apple-touch-icon.png', 'icono.svg'];
/** Lo que espera la página a la red antes de abrir la guardada. */
const PATIENCE = 3500;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      let files = [];
      try {
        files = await (await fetch('precache.json', { cache: 'no-store' })).json();
      } catch {
        /* en desarrollo no hay lista: se guarda lo que se vaya usando */
      }
      await cache.addAll([...new Set([...SHELL, ...files])].map((f) => new Request(f, { cache: 'reload' })));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith('nexo-') && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') event.respondWith(page(event));
  else event.respondWith(asset(req));
});

async function page(event) {
  const cache = await caches.open(CACHE);
  const net = fetch(event.request).then((res) => {
    if (res.ok) void cache.put('./', res.clone());
    return res;
  });
  event.waitUntil(net.catch(() => {}));
  const late = new Promise((resolve) => setTimeout(resolve, PATIENCE, null));
  try {
    const res = await Promise.race([net, late]);
    if (res) return res;
  } catch {
    /* sin conexión */
  }
  return (await cache.match('./', { ignoreVary: true })) ?? net;
}

async function asset(req) {
  const cache = await caches.open(CACHE);
  // Los archivos de la app llevan su huella en el nombre: si está guardado, es ese (da igual lo que diga «Vary»).
  const hit = await cache.match(req, { ignoreSearch: true, ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type === 'basic') void cache.put(req, res.clone());
  return res;
}
