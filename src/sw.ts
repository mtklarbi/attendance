// Source TypeScript version of the SW (the app registers /public/sw.js)
export {}

declare const self: ServiceWorkerGlobalScope

const CACHE_NAME = 'attendance-local-static-v1'
const QUEUE_DB = 'attendance-local'
const QUEUE_STORE = 'queue'

self.addEventListener('install', (event: ExtendableEvent) => {
  event.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(['/','/index.html'])))
  self.skipWaiting()
})

self.addEventListener('activate', (event: ExtendableEvent) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('fetch', (event: FetchEvent) => {
  const req = event.request
  const url = new URL(req.url)
  if (req.mode === 'navigate' || (req.method === 'GET' && url.origin === location.origin)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const fetchPromise = fetch(req).then((res) => {
          const resClone = res.clone()
          caches.open(CACHE_NAME).then((cache) => cache.put(req, resClone))
          return res
        }).catch(() => cached as Response)
        return cached || fetchPromise
      })
    )
  }
})

function idbOpen(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(QUEUE_DB, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(QUEUE_STORE)) db.createObjectStore(QUEUE_STORE, { keyPath: 'id', autoIncrement: true })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function idbAdd(record: any) {
  return idbOpen().then((db) => new Promise<void>((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite')
    tx.objectStore(QUEUE_STORE).add(record)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  }))
}

function idbGetAll() {
  return idbOpen().then((db) => new Promise<any[]>((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readonly')
    const req = tx.objectStore(QUEUE_STORE).getAll()
    req.onsuccess = () => resolve(req.result || [])
    req.onerror = () => reject(req.error)
  }))
}

function idbDelete(id: number) {
  return idbOpen().then((db) => new Promise<void>((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite')
    tx.objectStore(QUEUE_STORE).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  }))
}

async function flushQueue() {
  const items = await idbGetAll()
  for (const item of items) {
    try {
      await fetch(item.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(item.body),
      })
      await idbDelete(item.id)
    } catch {}
  }
}

self.addEventListener('message', (event: ExtendableMessageEvent) => {
  const data: any = event.data || {}
  if (data && data.type === 'queue-attendance' && data.url && data.body) {
    event.waitUntil(
      idbAdd({ url: data.url, body: data.body })
        .then(() => (self.registration as any).sync && self.registration.sync.register('attendance-sync'))
        .catch(() => {})
    )
  }
  if (data && data.type === 'flush-queue') {
    event.waitUntil(flushQueue())
  }
})

self.addEventListener('sync', (event: any) => {
  if (event.tag === 'attendance-sync') event.waitUntil(flushQueue())
})

self.addEventListener('online', () => { flushQueue() })

