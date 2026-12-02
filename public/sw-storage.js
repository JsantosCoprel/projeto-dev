/*
 * Service worker do modo teste: serve /storage/v1/object/{sign|public}/<bucket>/<path>
 * a partir do IndexedDB (mesmo banco/store do idb-keyval em src/data/localDb.ts).
 * Assim os links de anexos e imagens continuam válidos depois de recarregar a página.
 */
const DB = "portal-dev-coprel";
const STORE = "arquivos";
const RE = /\/storage\/v1\/object\/(?:sign|public|authenticated)\/(.+)$/;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

function readBlob(key) {
  return new Promise((resolve) => {
    const req = indexedDB.open(DB);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onerror = () => resolve(undefined);
    req.onsuccess = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) return resolve(undefined);
      const tx = db.transaction(STORE, "readonly");
      const get = tx.objectStore(STORE).get(key);
      get.onsuccess = () => resolve(get.result);
      get.onerror = () => resolve(undefined);
    };
  });
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  const m = url.pathname.match(RE);
  if (!m) return;
  const key = m[1].split("/").map(decodeURIComponent).join("/");
  event.respondWith(
    readBlob(key).then((blob) => {
      if (!blob) return new Response("Arquivo não encontrado", { status: 404 });
      const name = key.split("/").pop() || "arquivo";
      const headers = { "Content-Type": blob.type || "application/octet-stream" };
      if (url.searchParams.has("download"))
        headers["Content-Disposition"] = `attachment; filename="${encodeURIComponent(name)}"`;
      return new Response(blob, { headers });
    }),
  );
});
