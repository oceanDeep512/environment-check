export type CollectorStatus = 'ok' | 'error' | 'unsupported' | 'timeout'

export type CollectorResult<T = unknown> = {
  key: string
  label: string
  value: T | null
  durationMs: number
  status: CollectorStatus
  error?: string
}

export type Collector = () => Promise<CollectorResult>

export async function runCollector<T>(
  key: string,
  label: string,
  fn: () => Promise<T> | T,
  timeoutMs = 5000,
): Promise<CollectorResult<T>> {
  const start = performance.now()
  try {
    const value = await Promise.race([
      Promise.resolve().then(fn),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('timeout')), timeoutMs),
      ),
    ])
    return {
      key,
      label,
      value,
      durationMs: Math.round(performance.now() - start),
      status: 'ok',
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const status: CollectorStatus = message === 'timeout' ? 'timeout' : message.includes('unsupported') ? 'unsupported' : 'error'
    return {
      key,
      label,
      value: null,
      durationMs: Math.round(performance.now() - start),
      status,
      error: message,
    }
  }
}
