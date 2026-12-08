import { emptyProgress, mergeProgress, validateProgress, type Progress } from './progress.ts'

let database: Promise<IDBDatabase> | undefined

function connect() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('nihongo-study-v1', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('store')
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close()
        database = undefined
      }
      resolve(request.result)
    }
    request.onerror = () => reject(request.error)
  }).catch(error => {
    database = undefined
    throw error
  })
  return database
}

export async function readProgress(): Promise<Progress> {
  const db = await connect()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('store', 'readonly')
    const request = transaction.objectStore('store').get('progress')
    transaction.oncomplete = () => {
      try {
        resolve(validateProgress(request.result ?? emptyProgress))
      } catch (error) {
        reject(error)
      }
    }
    transaction.onabort = () => reject(transaction.error)
  })
}

export async function updateProgress(incoming: Progress): Promise<Progress> {
  const db = await connect()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('store', 'readwrite')
    const store = transaction.objectStore('store')
    const request = store.get('progress')
    let next: Progress
    let validationError: unknown
    request.onsuccess = () => {
      try {
        next = mergeProgress(validateProgress(request.result ?? emptyProgress), incoming)
        store.put(next, 'progress')
      } catch (error) {
        validationError = error
        transaction.abort()
      }
    }
    transaction.oncomplete = () => resolve(next)
    transaction.onabort = () => reject(validationError ?? transaction.error)
  })
}

async function accountStorageRequest<T>(mode: IDBTransactionMode, request: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await connect()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('store', mode)
    const operation = request(transaction.objectStore('store'))
    transaction.oncomplete = () => resolve(operation.result)
    transaction.onabort = () => reject(transaction.error)
  })
}

// Auth data has a separate key and never enters study exports or localStorage.
export const accountStorage = {
  getItem: (key: string) => accountStorageRequest<string | undefined>('readonly', store => store.get(`account:${key}`))
    .then(value => value ?? null),
  setItem: (key: string, value: string) => accountStorageRequest('readwrite', store => store.put(value, `account:${key}`))
    .then(() => undefined),
  removeItem: (key: string) => accountStorageRequest('readwrite', store => store.delete(`account:${key}`))
    .then(() => undefined),
}

export const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error)

export function recordId(prefix: 'plan' | 'session') {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return `${prefix}-${Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')}`
}
