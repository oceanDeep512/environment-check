import { runCollector } from './types'
import { sha256Hex } from '@/lib/hash'

type NativeCheck = {
  name: string
  status: 'native' | 'tampered' | 'missing' | 'error'
  detail: string
}

type ScopeSnapshot = {
  userAgent: string | null
  platform: string | null
  language: string | null
  languages: string[] | null
  hardwareConcurrency: number | null
  deviceMemory: number | null
  webdriver: boolean | null
  vendor: string | null
  maxTouchPoints: number | null
}

type ScopeCompare = {
  field: string
  main: unknown
  iframe: unknown
  worker: unknown
  consistent: boolean
}

function looksNative(fn: unknown): NativeCheck['status'] {
  if (typeof fn !== 'function') return 'missing'
  try {
    const src = Function.prototype.toString.call(fn)
    if (!src.includes('[native code]')) return 'tampered'
    return 'native'
  } catch {
    return 'error'
  }
}

function checkNative(name: string, fn: unknown): NativeCheck {
  const status = looksNative(fn)
  return {
    name,
    status,
    detail:
      status === 'native'
        ? '原生'
        : status === 'tampered'
          ? 'toString 不含 [native code]'
          : status === 'missing'
            ? '函数不存在'
            : '检测异常',
  }
}

function canvasOnce(): string {
  const canvas = document.createElement('canvas')
  canvas.width = 240
  canvas.height = 60
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('unsupported: no 2d context')
  ctx.textBaseline = 'top'
  ctx.font = '16px Arial'
  ctx.fillStyle = '#f60'
  ctx.fillRect(0, 0, 240, 20)
  ctx.fillStyle = '#069'
  ctx.fillText('integrity-canvas-测 试', 2, 2)
  ctx.fillStyle = 'rgba(102,204,0,0.7)'
  ctx.fillText('integrity-canvas-测 试', 4, 22)
  return canvas.toDataURL()
}

async function audioOnce(): Promise<number> {
  const Offline =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext
  if (!Offline) throw new Error('unsupported: OfflineAudioContext')
  const ctx = new Offline(1, 44100, 44100)
  const oscillator = ctx.createOscillator()
  oscillator.type = 'triangle'
  oscillator.frequency.value = 10000
  const compressor = ctx.createDynamicsCompressor()
  compressor.threshold.value = -50
  compressor.knee.value = 40
  compressor.ratio.value = 12
  compressor.attack.value = 0
  compressor.release.value = 0.25
  oscillator.connect(compressor)
  compressor.connect(ctx.destination)
  oscillator.start(0)
  const buffer = await ctx.startRendering()
  const data = buffer.getChannelData(0)
  let sum = 0
  for (let i = 4500; i < 5000; i++) sum += Math.abs(data[i] ?? 0)
  return sum
}

function snapshotMain(): ScopeSnapshot {
  return {
    userAgent: navigator.userAgent ?? null,
    platform: navigator.platform ?? null,
    language: navigator.language ?? null,
    languages: navigator.languages ? [...navigator.languages] : null,
    hardwareConcurrency: navigator.hardwareConcurrency ?? null,
    deviceMemory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null,
    webdriver: navigator.webdriver ?? null,
    vendor: navigator.vendor ?? null,
    maxTouchPoints: navigator.maxTouchPoints ?? null,
  }
}

async function snapshotIframe(): Promise<{ status: 'ok' | 'error'; value: ScopeSnapshot | null; error?: string }> {
  return new Promise((resolve) => {
    const iframe = document.createElement('iframe')
    iframe.setAttribute('sandbox', 'allow-scripts')
    iframe.style.cssText = 'position:absolute;width:0;height:0;border:0;left:-9999px;top:-9999px;'
    const html = `<!doctype html><html><body><script>
      parent.postMessage({
        __fpScope: 'iframe',
        payload: {
          userAgent: navigator.userAgent != null ? navigator.userAgent : null,
          platform: navigator.platform != null ? navigator.platform : null,
          language: navigator.language != null ? navigator.language : null,
          languages: navigator.languages ? Array.from(navigator.languages) : null,
          hardwareConcurrency: navigator.hardwareConcurrency != null ? navigator.hardwareConcurrency : null,
          deviceMemory: navigator.deviceMemory != null ? navigator.deviceMemory : null,
          webdriver: typeof navigator.webdriver === 'boolean' ? navigator.webdriver : null,
          vendor: navigator.vendor != null ? navigator.vendor : null,
          maxTouchPoints: navigator.maxTouchPoints != null ? navigator.maxTouchPoints : null
        }
      }, '*');
    <\/script></body></html>`
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }))

    const timer = setTimeout(() => {
      cleanup()
      resolve({ status: 'error', value: null, error: 'iframe 超时' })
    }, 2500)

    function onMessage(ev: MessageEvent) {
      // 必须来自本探测 iframe，防止其它 frame / 扩展注入伪造快照
      if (ev.source !== iframe.contentWindow) return
      const data = ev.data
      if (!data || data.__fpScope !== 'iframe') return
      cleanup()
      resolve({ status: 'ok', value: data.payload as ScopeSnapshot })
    }

    function cleanup() {
      clearTimeout(timer)
      window.removeEventListener('message', onMessage)
      iframe.remove()
      URL.revokeObjectURL(url)
    }

    window.addEventListener('message', onMessage)
    document.body.appendChild(iframe)
    iframe.src = url
  })
}

async function snapshotWorker(): Promise<{ status: 'ok' | 'error' | 'unsupported'; value: ScopeSnapshot | null; error?: string }> {
  if (typeof Worker === 'undefined') {
    return { status: 'unsupported', value: null, error: 'Worker 不可用' }
  }
  return new Promise((resolve) => {
    const code = `
      self.onmessage = function () {
        var n = self.navigator || {};
        self.postMessage({
          userAgent: n.userAgent != null ? n.userAgent : null,
          platform: n.platform != null ? n.platform : null,
          language: n.language != null ? n.language : null,
          languages: n.languages ? Array.from(n.languages) : null,
          hardwareConcurrency: n.hardwareConcurrency != null ? n.hardwareConcurrency : null,
          deviceMemory: n.deviceMemory != null ? n.deviceMemory : null,
          webdriver: typeof n.webdriver === 'boolean' ? n.webdriver : null,
          vendor: n.vendor != null ? n.vendor : null,
          maxTouchPoints: n.maxTouchPoints != null ? n.maxTouchPoints : null
        });
      };
    `
    let worker: Worker
    try {
      const blob = new Blob([code], { type: 'application/javascript' })
      const url = URL.createObjectURL(blob)
      worker = new Worker(url)
      URL.revokeObjectURL(url)
    } catch (e) {
      return resolve({
        status: 'error',
        value: null,
        error: e instanceof Error ? e.message : String(e),
      })
    }

    const timer = setTimeout(() => {
      worker.terminate()
      resolve({ status: 'error', value: null, error: 'Worker 超时' })
    }, 2500)

    worker.onmessage = (ev) => {
      clearTimeout(timer)
      worker.terminate()
      resolve({ status: 'ok', value: ev.data as ScopeSnapshot })
    }
    worker.onerror = (ev) => {
      clearTimeout(timer)
      worker.terminate()
      resolve({ status: 'error', value: null, error: ev.message || 'Worker 错误' })
    }
    worker.postMessage('go')
  })
}

function compareScopes(
  main: ScopeSnapshot,
  iframe: ScopeSnapshot | null,
  worker: ScopeSnapshot | null,
): ScopeCompare[] {
  const fields: (keyof ScopeSnapshot)[] = [
    'userAgent',
    'platform',
    'language',
    'hardwareConcurrency',
    'deviceMemory',
    'webdriver',
    'vendor',
    'maxTouchPoints',
  ]
  return fields.map((field) => {
    const m = main[field]
    const i = iframe ? iframe[field] : null
    const w = worker ? worker[field] : null
    // 仅比较各方都有值的字段；Worker/iframe 缺失（null）视为该作用域不支持，不算篡改
    const parts = [
      { scope: 'main', value: m },
      { scope: 'iframe', value: i },
      { scope: 'worker', value: w },
    ].filter((p) => p.value !== null && p.value !== undefined)
    const consistent =
      parts.length <= 1 ||
      parts.every((p) => JSON.stringify(p.value) === JSON.stringify(parts[0]!.value))
    return {
      field,
      main: m,
      iframe: i,
      worker: w,
      consistent,
    }
  })
}

export function collectIntegrity() {
  return runCollector(
    'integrity',
    '谎言 / 篡改检测',
    async () => {
      const nativeChecks: NativeCheck[] = [
        checkNative('Function.prototype.toString', Function.prototype.toString),
        checkNative('HTMLCanvasElement.prototype.toDataURL', HTMLCanvasElement.prototype.toDataURL),
        checkNative('HTMLCanvasElement.prototype.getContext', HTMLCanvasElement.prototype.getContext),
        checkNative(
          'CanvasRenderingContext2D.prototype.getImageData',
          CanvasRenderingContext2D.prototype.getImageData,
        ),
        checkNative('OfflineAudioContext', window.OfflineAudioContext),
        checkNative('AudioBuffer.prototype.getChannelData', AudioBuffer?.prototype?.getChannelData),
        checkNative('Navigator.prototype.webdriver getter', (() => {
          try {
            return Object.getOwnPropertyDescriptor(Navigator.prototype, 'webdriver')?.get
          } catch {
            return undefined
          }
        })()),
        checkNative('Worker', window.Worker),
        checkNative('RTCPeerConnection', window.RTCPeerConnection),
      ]

      const nativeTampered = nativeChecks.filter((c) => c.status === 'tampered' || c.status === 'error')

      // Canvas 多次测量
      let canvasStability: {
        status: 'stable' | 'unstable' | 'error'
        hashes: string[]
        detail: string
      }
      try {
        const raws = [canvasOnce(), canvasOnce(), canvasOnce()]
        const hashes = await Promise.all(raws.map((r) => sha256Hex(r)))
        const stable = hashes.every((h) => h === hashes[0])
        canvasStability = {
          status: stable ? 'stable' : 'unstable',
          hashes,
          detail: stable ? '三次 Canvas 哈希一致' : '三次 Canvas 哈希不一致（可能被噪声注入 / 篡改）',
        }
      } catch (e) {
        canvasStability = {
          status: 'error',
          hashes: [],
          detail: e instanceof Error ? e.message : String(e),
        }
      }

      // Audio 多次测量
      let audioStability: {
        status: 'stable' | 'unstable' | 'error' | 'unsupported'
        values: number[]
        detail: string
      }
      try {
        const values = [await audioOnce(), await audioOnce()]
        const a = values[0] ?? 0
        const b = values[1] ?? 0
        const denom = Math.max(Math.abs(a), Math.abs(b), 1e-12)
        const rel = Math.abs(a - b) / denom
        const stable = rel < 1e-9
        audioStability = {
          status: stable ? 'stable' : 'unstable',
          values,
          detail: stable
            ? '两次音频测量一致'
            : `两次音频测量不一致 relΔ=${rel.toExponential(2)}（可能被噪声注入 / 篡改）`,
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        audioStability = {
          status: msg.includes('unsupported') ? 'unsupported' : 'error',
          values: [],
          detail: msg,
        }
      }

      const main = snapshotMain()
      const [iframeRes, workerRes] = await Promise.all([snapshotIframe(), snapshotWorker()])
      const comparisons = compareScopes(main, iframeRes.value, workerRes.value)
      const inconsistent = comparisons.filter((c) => !c.consistent)

      let scopeStatus: 'pass' | 'fail' | 'partial' | 'error' = 'pass'
      if (iframeRes.status === 'error' && workerRes.status !== 'ok') scopeStatus = 'error'
      else if (iframeRes.status === 'error' || workerRes.status === 'error' || workerRes.status === 'unsupported') {
        scopeStatus = inconsistent.length ? 'fail' : 'partial'
      } else if (inconsistent.length) scopeStatus = 'fail'

      return {
        native: {
          status: nativeTampered.length ? 'fail' : 'pass',
          tamperedCount: nativeTampered.length,
          checks: nativeChecks,
        },
        canvasStability,
        audioStability,
        scopes: {
          status: scopeStatus,
          main,
          iframe: iframeRes,
          worker: workerRes,
          comparisons,
          inconsistentFields: inconsistent.map((c) => c.field),
          detail:
            scopeStatus === 'pass'
              ? '主页面 / iframe / Worker 关键信号一致'
              : scopeStatus === 'fail'
                ? `不一致字段：${inconsistent.map((c) => c.field).join(', ') || '（采集失败）'}`
                : scopeStatus === 'partial'
                  ? '部分作用域不可用，已比对可用侧'
                  : 'iframe 与 Worker 均采集失败',
        },
      }
    },
    12000,
  )
}
