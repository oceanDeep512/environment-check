import { runCollector } from './types'

type Signal = {
  key: string
  result: 'likely' | 'unlikely' | 'unknown'
  detail: string
}

async function chromeQuotaSignal(): Promise<Signal> {
  try {
    if (!navigator.storage?.estimate) {
      return { key: 'storage_estimate', result: 'unknown', detail: 'storage.estimate 不可用' }
    }
    const est = await navigator.storage.estimate()
    const quota = est.quota ?? null
    // Chromium 无痕常见配额显著偏小（量级约几十到一两百 MB）；非确定性，仅作信号
    if (quota != null && quota > 0 && quota < 120 * 1024 * 1024) {
      return {
        key: 'storage_estimate',
        result: 'likely',
        detail: `quota≈${Math.round(quota / 1024 / 1024)}MB（偏小，常见于 Chromium 无痕）`,
      }
    }
    if (quota != null) {
      return {
        key: 'storage_estimate',
        result: 'unlikely',
        detail: `quota≈${Math.round(quota / 1024 / 1024)}MB`,
      }
    }
    return { key: 'storage_estimate', result: 'unknown', detail: 'quota 未知' }
  } catch (e) {
    return {
      key: 'storage_estimate',
      result: 'unknown',
      detail: e instanceof Error ? e.message : String(e),
    }
  }
}

async function indexedDbSignal(): Promise<Signal> {
  try {
    if (!window.indexedDB) {
      return { key: 'indexeddb', result: 'unknown', detail: 'indexedDB 不可用' }
    }
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('fp-incognito-probe')
      req.onerror = () => reject(req.error ?? new Error('indexedDB open failed'))
      req.onsuccess = () => {
        req.result.close()
        try {
          indexedDB.deleteDatabase('fp-incognito-probe')
        } catch {
          /* ignore */
        }
        resolve()
      }
    })
    return { key: 'indexeddb', result: 'unlikely', detail: 'indexedDB 可打开' }
  } catch (e) {
    // Firefox 隐私窗口 historically 会拒绝 indexedDB
    return {
      key: 'indexeddb',
      result: 'likely',
      detail: `indexedDB 失败：${e instanceof Error ? e.message : String(e)}`,
    }
  }
}

function storageAccessSignal(): Signal {
  try {
    const key = '__fp_incognito_probe__'
    localStorage.setItem(key, '1')
    localStorage.removeItem(key)
    sessionStorage.setItem(key, '1')
    sessionStorage.removeItem(key)
    return { key: 'web_storage', result: 'unlikely', detail: 'local/sessionStorage 可写' }
  } catch (e) {
    return {
      key: 'web_storage',
      result: 'likely',
      detail: `存储写入失败：${e instanceof Error ? e.message : String(e)}`,
    }
  }
}

export function collectIncognito() {
  return runCollector(
    'incognito',
    '无痕模式',
    async () => {
      const signals = await Promise.all([
        chromeQuotaSignal(),
        indexedDbSignal(),
        Promise.resolve(storageAccessSignal()),
      ])

      const likely = signals.filter((s) => s.result === 'likely').length
      const unlikely = signals.filter((s) => s.result === 'unlikely').length

      let verdict: 'likely' | 'unlikely' | 'inconclusive' = 'inconclusive'
      if (likely >= 2 && likely > unlikely) verdict = 'likely'
      else if (unlikely >= 2 && unlikely > likely) verdict = 'unlikely'

      return {
        verdict,
        confidence: verdict === 'inconclusive' ? 'low' : 'medium',
        signals,
        note: '启发式推断，非浏览器官方 API；结论不确定时标为 inconclusive，不伪造。',
      }
    },
    5000,
  )
}
