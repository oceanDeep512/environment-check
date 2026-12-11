import { runCollector } from './types'

export function collectStorage() {
  return runCollector('storage', '存储', async () => {
    const cookieEnabled = navigator.cookieEnabled
    let localStorageOk = false
    let sessionStorageOk = false
    let indexedDBOk = false
    let quota: { usage?: number; quota?: number } | null = null

    try {
      const k = '__fp_test__'
      localStorage.setItem(k, '1')
      localStorageOk = localStorage.getItem(k) === '1'
      localStorage.removeItem(k)
    } catch {
      localStorageOk = false
    }

    try {
      const k = '__fp_test__'
      sessionStorage.setItem(k, '1')
      sessionStorageOk = sessionStorage.getItem(k) === '1'
      sessionStorage.removeItem(k)
    } catch {
      sessionStorageOk = false
    }

    try {
      if (indexedDB) {
        await new Promise<void>((resolve, reject) => {
          const req = indexedDB.open('__fp_test_db__', 1)
          req.onerror = () => reject(req.error ?? new Error('idb error'))
          req.onsuccess = () => {
            req.result.close()
            indexedDB.deleteDatabase('__fp_test_db__')
            resolve()
          }
        })
        indexedDBOk = true
      }
    } catch {
      indexedDBOk = false
    }

    try {
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate()
        quota = { usage: est.usage, quota: est.quota }
      }
    } catch {
      quota = null
    }

    return {
      cookieEnabled,
      localStorage: localStorageOk,
      sessionStorage: sessionStorageOk,
      indexedDB: indexedDBOk,
      quota,
    }
  })
}
