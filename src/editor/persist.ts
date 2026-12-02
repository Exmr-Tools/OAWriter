// The working document, kept in this browser's IndexedDB so a reload or crash loses nothing.
// Nothing here leaves the machine.

export interface StoredDoc {
  bytes: Uint8Array
  name: string
  savedAt: number
}

const DB = 'oawriter'
const STORE = 'docs'
const KEY = 'current'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const req = fn(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export async function loadCurrentDoc(): Promise<StoredDoc | null> {
  try {
    const v = await run<StoredDoc | undefined>('readonly', (s) => s.get(KEY))
    return v && v.bytes?.length ? v : null
  } catch {
    return null // private mode / storage blocked: start fresh
  }
}

export async function saveCurrentDoc(doc: StoredDoc): Promise<void> {
  await run('readwrite', (s) => s.put(doc, KEY))
}

export async function clearCurrentDoc(): Promise<void> {
  await run('readwrite', (s) => s.delete(KEY))
}
