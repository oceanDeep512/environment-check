import { Hono } from 'hono'
import { hashIp } from '../utils/hash'

type Bindings = {
  DB: D1Database
  IP_CACHE: KVNamespace
  IP_HASH_SALT: string
  IPAPI_IS_KEY?: string
}

type ReportBody = {
  visitorId: string
  components?: Record<string, unknown>
  consistencyScore?: number
  userAgent?: string
}

export const reportRoutes = new Hono<{ Bindings: Bindings }>()

reportRoutes.post('/report', async (c) => {
  let body: ReportBody
  try {
    body = await c.req.json<ReportBody>()
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON' }, 400)
  }

  const visitorId = typeof body.visitorId === 'string' ? body.visitorId.trim().toLowerCase() : ''
  if (!/^[a-f0-9]{16,128}$/.test(visitorId)) {
    return c.json({ ok: false, error: 'visitorId must be a hex hash (16-128 chars)' }, 400)
  }

  const ip =
    c.req.header('CF-Connecting-IP') ||
    c.req.header('x-real-ip') ||
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
    '127.0.0.1'

  const ipHash = await hashIp(ip, c.env.IP_HASH_SALT || 'dev-salt')
  const now = Date.now()
  const country = c.req.raw.cf?.country ?? null
  const asn = c.req.raw.cf?.asn ?? null
  const ua = (body.userAgent || c.req.header('user-agent') || '').slice(0, 512)
  const score =
    typeof body.consistencyScore === 'number' && Number.isFinite(body.consistencyScore)
      ? Math.max(0, Math.min(100, body.consistencyScore))
      : null

  const existing = await c.env.DB.prepare('SELECT hash, hits FROM fingerprints WHERE hash = ?')
    .bind(visitorId)
    .first<{ hash: string; hits: number }>()

  if (existing) {
    await c.env.DB.prepare(
      'UPDATE fingerprints SET last_seen = ?, hits = hits + 1 WHERE hash = ?',
    )
      .bind(now, visitorId)
      .run()
  } else {
    await c.env.DB.prepare(
      'INSERT INTO fingerprints (hash, first_seen, last_seen, hits) VALUES (?, ?, ?, 1)',
    )
      .bind(visitorId, now, now)
      .run()
  }

  await c.env.DB.prepare(
    'INSERT INTO visits (ts, fp_hash, ip_hash, country, asn, user_agent, consistency_score) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(now, visitorId, ipHash, country, asn, ua, score)
    .run()

  const row = await c.env.DB.prepare('SELECT hits, first_seen, last_seen FROM fingerprints WHERE hash = ?')
    .bind(visitorId)
    .first<{ hits: number; first_seen: number; last_seen: number }>()

  const totals = await c.env.DB.prepare(
    'SELECT COUNT(*) as fingerprintCount, COALESCE(SUM(hits), 0) as totalHits FROM fingerprints',
  ).first<{ fingerprintCount: number; totalHits: number }>()

  const hits = row?.hits ?? 1
  const fingerprintCount = Number(totals?.fingerprintCount ?? 1)
  const totalHits = Number(totals?.totalHits ?? 1)
  const uniqueness = totalHits > 0 ? hits / totalHits : 1

  return c.json({
    ok: true,
    visitorId,
    hits,
    firstSeen: row?.first_seen ?? now,
    lastSeen: row?.last_seen ?? now,
    fingerprintCount,
    totalHits,
    uniqueness,
    uniquenessLabel:
      hits <= 1
        ? '首次见到 / 很独特'
        : uniqueness <= 0.01
          ? '非常独特'
          : uniqueness <= 0.05
            ? '较独特'
            : uniqueness <= 0.2
              ? '一般'
              : '较常见',
  })
})
