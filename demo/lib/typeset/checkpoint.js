// @ts-check
// Persistent glyph checkpoint storage for resumable batch font builds: IndexedDB in browsers, with
// an in-memory store for tests and environments without IndexedDB.

/**
 * @template T
 * @typedef {{
 *   getMany: (keys: string[]) => Promise<Map<string, T>>,
 *   setMany: (entries: [string, T][]) => Promise<void>,
 *   clear?: () => Promise<void>,
 * }} GlyphCheckpointStore
 */

/**
 * In-memory checkpoint store, useful for tests and non-browser environments.
 * @template T
 * @returns {GlyphCheckpointStore<T>}
 */
export function createMemoryCheckpointStore() {
  /** @type {Map<string, T>} */
  const data = new Map()
  return {
    async getMany(keys) {
      /** @type {Map<string, T>} */
      const out = new Map()
      for (const key of keys) {
        if (data.has(key)) out.set(key, /** @type {T} */ (data.get(key)))
      }
      return out
    },
    async setMany(entries) {
      for (const [key, value] of entries) data.set(key, value)
    },
    async clear() {
      data.clear()
    },
  }
}

/**
 * IndexedDB-backed checkpoint store for browser batch runs. Falls back silently to a no-op store
 * if IndexedDB is unavailable or blocked (for example, in private browsing or Node/Bun).
 * @template T
 * @param {{ dbName?: string, storeName?: string, version?: number }} [options]
 * @returns {GlyphCheckpointStore<T>}
 */
export function createIndexedDbCheckpointStore({
  dbName = 'ids-typeset-glyphs',
  storeName = 'glyphs',
  version = 1,
} = {}) {
  /** @type {Promise<IDBDatabase | null> | null} */
  let dbPromise = null

  /** @returns {Promise<IDBDatabase | null>} */
  function openDb() {
    if (dbPromise) return dbPromise
    if (typeof indexedDB === 'undefined') return Promise.resolve(null)
    dbPromise = new Promise(resolve => {
      try {
        const request = indexedDB.open(dbName, version)
        request.onupgradeneeded = () => {
          const db = request.result
          if (!db.objectStoreNames.contains(storeName)) db.createObjectStore(storeName)
        }
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => resolve(null)
        request.onblocked = () => resolve(null)
      } catch {
        resolve(null)
      }
    })
    return dbPromise
  }

  return {
    async getMany(keys) {
      /** @type {Map<string, T>} */
      const out = new Map()
      if (!keys.length) return out
      const db = await openDb()
      if (!db) return out
      return await new Promise(resolve => {
        try {
          const tx = db.transaction(storeName, 'readonly')
          const store = tx.objectStore(storeName)
          for (const key of keys) {
            const req = store.get(key)
            req.onsuccess = () => {
              if (req.result !== undefined) out.set(key, req.result)
            }
          }
          tx.oncomplete = () => resolve(out)
          tx.onerror = () => resolve(out)
          tx.onabort = () => resolve(out)
        } catch {
          resolve(out)
        }
      })
    },
    async setMany(entries) {
      if (!entries.length) return
      const db = await openDb()
      if (!db) return
      await new Promise(resolve => {
        try {
          const tx = db.transaction(storeName, 'readwrite')
          const store = tx.objectStore(storeName)
          for (const [key, value] of entries) store.put(value, key)
          tx.oncomplete = () => resolve(undefined)
          tx.onerror = () => resolve(undefined)
          tx.onabort = () => resolve(undefined)
        } catch {
          resolve(undefined)
        }
      })
    },
    async clear() {
      const db = await openDb()
      if (!db) return
      await new Promise(resolve => {
        try {
          const tx = db.transaction(storeName, 'readwrite')
          tx.objectStore(storeName).clear()
          tx.oncomplete = () => resolve(undefined)
          tx.onerror = () => resolve(undefined)
          tx.onabort = () => resolve(undefined)
        } catch {
          resolve(undefined)
        }
      })
    },
  }
}
