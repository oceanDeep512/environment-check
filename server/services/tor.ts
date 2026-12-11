const TOR_LIST_URL = 'https://check.torproject.org/torbulkexitlist'
const TOR_KV_KEY = 'tor:exit-list'
const TOR_META_KEY = 'tor:updated_at'

export async function refreshTorExitList(kv: KVNamespace): Promise<{ count: number; updatedAt: number }> {
  const res = await fetch(TOR_LIST_URL, {
    headers: { 'User-Agent': 'fingerprint-site/1.0 (+https://github.com/oceanDeep512)' },
  })
  if (!res.ok) {
    throw new Error(`Tor list fetch failed: ${res.status}`)
  }
  const text = await res.text()
  const ips = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))

  const set = new Set(ips)
  const payload = JSON.stringify([...set])
  const updatedAt = Date.now()
  await kv.put(TOR_KV_KEY, payload, { expirationTtl: 60 * 60 * 24 })
  await kv.put(TOR_META_KEY, String(updatedAt), { expirationTtl: 60 * 60 * 24 })
  return { count: set.size, updatedAt }
}

export type TorExitCheck = {
  /** true/false 仅在列表可用时给出；拉取失败或无缓存时为 null（未知） */
  isTor: boolean | null
  ok: boolean
  listAgeMs: number | null
  note?: string
}

export async function isTorExit(kv: KVNamespace, ip: string): Promise<TorExitCheck> {
  let raw = await kv.get(TOR_KV_KEY)
  if (!raw) {
    try {
      await refreshTorExitList(kv)
      raw = await kv.get(TOR_KV_KEY)
    } catch (e) {
      return {
        isTor: null,
        ok: false,
        listAgeMs: null,
        note: e instanceof Error ? e.message : 'Tor 出口列表拉取失败',
      }
    }
  }

  if (!raw) {
    return {
      isTor: null,
      ok: false,
      listAgeMs: null,
      note: 'Tor 出口列表不可用',
    }
  }

  let list: string[]
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) {
      return {
        isTor: null,
        ok: false,
        listAgeMs: null,
        note: 'Tor 出口列表缓存格式无效',
      }
    }
    list = parsed.map(String)
  } catch {
    return {
      isTor: null,
      ok: false,
      listAgeMs: null,
      note: 'Tor 出口列表缓存损坏',
    }
  }

  const updatedAtRaw = await kv.get(TOR_META_KEY)
  const updatedAt = updatedAtRaw ? Number(updatedAtRaw) : null
  return {
    isTor: list.includes(ip),
    ok: true,
    listAgeMs: updatedAt ? Date.now() - updatedAt : null,
  }
}
