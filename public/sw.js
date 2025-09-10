const CACHE_NAME = 'attendance-local-static-v1';
const API_ATTENDANCE_PATH = '/attendance';
const QUEUE_DB = 'attendance-local';
const QUEUE_STORE = 'queue';

// Basic asset caching for navigation and same-origin GETs
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(['/','/index.html']))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // Cache-first for navigations and same-origin GETs
  if (req.mode === 'navigate' || (req.method === 'GET' && url.origin === location.origin)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const fetchPromise = fetch(req).then((res) => {
          const resClone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, resClone));
          return res;
        }).catch(() => cached);
        return cached || fetchPromise;
      })
    );
    return;
  }
});

// Simple IndexedDB helpers
function idbOpen() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(QUEUE_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        db.createObjectStore(QUEUE_STORE, { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbAdd(record) {
  return idbOpen().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    tx.objectStore(QUEUE_STORE).add(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  }));
}

function idbGetAll() {
  return idbOpen().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readonly');
    const req = tx.objectStore(QUEUE_STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  }));
}

function idbDelete(id) {
  return idbOpen().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    tx.objectStore(QUEUE_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  }));
}

async function flushQueue() {
  const items = await idbGetAll();
  for (const item of items) {
    try {
      await fetch(item.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(item.body),
      });
      await idbDelete(item.id);
    } catch (e) {
      // keep in queue
    }
  }
}

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data && data.type === 'queue-attendance' && data.url && data.body) {
    idbAdd({ url: data.url, body: data.body })
      .then(() => self.registration.sync && self.registration.sync.register('attendance-sync'))
      .catch(() => {});
  }
  if (data && data.type === 'flush-queue') {
    event.waitUntil(flushQueue());
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'attendance-sync') {
    event.waitUntil(flushQueue());
  }
});

self.addEventListener('online', () => {
  flushQueue();
});

