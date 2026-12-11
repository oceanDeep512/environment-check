import { isTorExit } from './tor'
import { sha256Hex } from '../utils/hash'

export type IntelSourceStatus = {
  id: string
  label: string
  ok: boolean
  note?: string
  /** 该来源是否免密钥 */
  noKey: boolean
  attribution: string
}

export type IpIntelResult = {
  /** 主汇总来源标签 */
  source: string
  /** 是否包含明文 IP：响应里由路由层填入，缓存中不含 */
  ip?: string
  isVpn: boolean | null
  isProxy: boolean | null
  isDatacenter: boolean | null
  isTor: boolean | null
  isAbuser: boolean | null
  company: string | null
  asn: number | null
  asnOrg: string | null
  countryCode: string | null
  timezone: string | null
  rawSummary: Record<string, unknown>
  sources: IntelSourceStatus[]
  crossCheck: {
    countryMatch: boolean | null
    asnMatch: boolean | null
    detail: string
  }
  note?: string
}

type EnvLike = {
  IP_CACHE: KVNamespace
  IPAPI_IS_KEY?: string
  IP_HASH_SALT?: string
}

type CachedIntel = Omit<IpIntelResult, 'ip'>

function heuristicDatacenter(org: string | null | undefined): boolean | null {
  if (!org) return null
  const s = org.toLowerCase()
  const keywords = [
    'cloud',
    'hosting',
    'server',
    'vps',
    'datacenter',
    'data center',
    'digitalocean',
    'amazon',
    'google',
    'microsoft',
    'azure',
    'ovh',
    'hetzner',
    'linode',
    'vultr',
    'contabo',
    'alibaba',
    'tencent',
    'cloudflare',
  ]
  return keywords.some((k) => s.includes(k))
}

export function isPrivateOrLocal(ip: string): boolean {
  const raw = ip.trim().toLowerCase()
  // IPv4-mapped IPv6 → 提取内嵌 IPv4 再判断
  const v4mapped = raw.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/)
  const v4 = v4mapped?.[1] ?? (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(raw) ? raw : null)

  if (raw === '127.0.0.1' || raw === '::1' || raw === 'localhost') return true
  if (v4) {
    if (v4 === '127.0.0.1' || /^127\./.test(v4)) return true
    if (/^10\./.test(v4) || /^192\.168\./.test(v4) || /^172\.(1[6-9]|2\d|3[0-1])\./.test(v4)) return true
    if (/^169\.254\./.test(v4) || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(v4)) return true
  }
  if (raw.startsWith('fc') || raw.startsWith('fd') || raw.startsWith('fe80')) return true
  return false
}

async function cacheKeyForIp(ip: string, salt: string): Promise<string> {
  // v2：Tor 失败改为 null、私网 isTor 不再写 false，需与旧缓存隔离
  const digest = await sha256Hex(`${salt}|ipintel|v2|${ip}`)
  return `ipintel:v2:h:${digest.slice(0, 40)}`
}

type IpWhoResult = {
  ok: boolean
  countryCode: string | null
  asn: number | null
  org: string | null
  isp: string | null
  timezone: string | null
  note?: string
}

async function fetchIpWho(ip: string): Promise<IpWhoResult> {
  try {
    const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'fingerprint-site/0.2' },
    })
    if (!res.ok) return { ok: false, countryCode: null, asn: null, org: null, isp: null, timezone: null, note: `HTTP ${res.status}` }
    const data = (await res.json()) as Record<string, unknown>
    if (data.success === false) {
      return {
        ok: false,
        countryCode: null,
        asn: null,
        org: null,
        isp: null,
        timezone: null,
        note: String(data.message || 'success=false'),
      }
    }
    const conn =
      data.connection && typeof data.connection === 'object'
        ? (data.connection as Record<string, unknown>)
        : null
    const tz =
      data.timezone && typeof data.timezone === 'object'
        ? (data.timezone as Record<string, unknown>)
        : null
    return {
      ok: true,
      countryCode: typeof data.country_code === 'string' ? data.country_code : null,
      asn: typeof conn?.asn === 'number' ? conn.asn : null,
      org: typeof conn?.org === 'string' ? conn.org : null,
      isp: typeof conn?.isp === 'string' ? conn.isp : null,
      timezone: typeof tz?.id === 'string' ? tz.id : null,
    }
  } catch (e) {
    return {
      ok: false,
      countryCode: null,
      asn: null,
      org: null,
      isp: null,
      timezone: null,
      note: e instanceof Error ? e.message : String(e),
    }
  }
}

type ProxyCheckResult = {
  ok: boolean
  isProxy: boolean | null
  isVpn: boolean | null
  isTor: boolean | null
  isDatacenter: boolean | null
  asn: number | null
  org: string | null
  countryCode: string | null
  type: string | null
  note?: string
}

async function fetchProxyCheck(ip: string): Promise<ProxyCheckResult> {
  try {
    const url = new URL(`https://proxycheck.io/v2/${encodeURIComponent(ip)}`)
    url.searchParams.set('vpn', '1')
    url.searchParams.set('asn', '1')
    url.searchParams.set('risk', '1')
    const res = await fetch(url.toString(), {
      headers: { Accept: 'application/json', 'User-Agent': 'fingerprint-site/0.2' },
    })
    if (res.status === 429) {
      return {
        ok: false,
        isProxy: null,
        isVpn: null,
        isTor: null,
        isDatacenter: null,
        asn: null,
        org: null,
        countryCode: null,
        type: null,
        note: '速率限制（免密钥约 100 次/日）',
      }
    }
    if (!res.ok) {
      return {
        ok: false,
        isProxy: null,
        isVpn: null,
        isTor: null,
        isDatacenter: null,
        asn: null,
        org: null,
        countryCode: null,
        type: null,
        note: `HTTP ${res.status}`,
      }
    }
    const data = (await res.json()) as Record<string, unknown>
    if (data.status !== 'ok' && data.status !== 'warning') {
      return {
        ok: false,
        isProxy: null,
        isVpn: null,
        isTor: null,
        isDatacenter: null,
        asn: null,
        org: null,
        countryCode: null,
        type: null,
        note: String(data.message || data.status || 'denied'),
      }
    }
    const row = (data[ip] && typeof data[ip] === 'object' ? data[ip] : null) as Record<
      string,
      unknown
    > | null
    if (!row) {
      return {
        ok: false,
        isProxy: null,
        isVpn: null,
        isTor: null,
        isDatacenter: null,
        asn: null,
        org: null,
        countryCode: null,
        type: null,
        note: '响应缺少 IP 条目',
      }
    }
    const proxyYes = row.proxy === 'yes' || row.proxy === true
    const type = typeof row.type === 'string' ? row.type : null
    const typeLower = (type || '').toLowerCase()
    const asnRaw = typeof row.asn === 'string' ? row.asn : null
    const asnNum = asnRaw ? Number(String(asnRaw).replace(/^AS/i, '')) : NaN
    return {
      ok: true,
      isProxy: proxyYes && !/vpn|tor/i.test(typeLower) ? true : proxyYes ? true : false,
      isVpn: proxyYes && /vpn/i.test(typeLower),
      isTor: proxyYes && /tor/i.test(typeLower),
      isDatacenter:
        /hosting|business|company|datacenter|cloud/i.test(typeLower) ||
        heuristicDatacenter(typeof row.provider === 'string' ? row.provider : null) === true,
      asn: Number.isFinite(asnNum) ? asnNum : null,
      org:
        (typeof row.organisation === 'string' && row.organisation) ||
        (typeof row.provider === 'string' && row.provider) ||
        null,
      countryCode: typeof row.isocode === 'string' ? row.isocode : null,
      type,
    }
  } catch (e) {
    return {
      ok: false,
      isProxy: null,
      isVpn: null,
      isTor: null,
      isDatacenter: null,
      asn: null,
      org: null,
      countryCode: null,
      type: null,
      note: e instanceof Error ? e.message : String(e),
    }
  }
}

type IpapiIsResult = {
  ok: boolean
  isVpn: boolean | null
  isProxy: boolean | null
  isDatacenter: boolean | null
  isTor: boolean | null
  isAbuser: boolean | null
  company: string | null
  asn: number | null
  asnOrg: string | null
  countryCode: string | null
  note?: string
}

async function fetchIpapiIs(ip: string, apiKey: string): Promise<IpapiIsResult> {
  try {
    const url = new URL('https://api.ipapi.is/')
    url.searchParams.set('q', ip)
    url.searchParams.set('key', apiKey)
    const res = await fetch(url.toString(), {
      headers: { Accept: 'application/json' },
      cf: { cacheTtl: 0 },
    } as RequestInit)
    if (!res.ok) {
      return {
        ok: false,
        isVpn: null,
        isProxy: null,
        isDatacenter: null,
        isTor: null,
        isAbuser: null,
        company: null,
        asn: null,
        asnOrg: null,
        countryCode: null,
        note: `HTTP ${res.status}`,
      }
    }
    const data = (await res.json()) as Record<string, unknown>
    const company =
      data.company && typeof data.company === 'object'
        ? ((data.company as Record<string, unknown>).name as string | undefined) ?? null
        : null
    const asnObj =
      data.asn && typeof data.asn === 'object' ? (data.asn as Record<string, unknown>) : null
    return {
      ok: true,
      isVpn: Boolean(data.is_vpn),
      isProxy: Boolean(data.is_proxy),
      isDatacenter: Boolean(data.is_datacenter),
      isTor: Boolean(data.is_tor),
      isAbuser: Boolean(data.is_abuser),
      company,
      asn: typeof asnObj?.asn === 'number' ? asnObj.asn : null,
      asnOrg: typeof asnObj?.org === 'string' ? asnObj.org : null,
      countryCode:
        data.location && typeof data.location === 'object'
          ? ((data.location as Record<string, unknown>).country_code as string | undefined) ?? null
          : null,
    }
  } catch (e) {
    return {
      ok: false,
      isVpn: null,
      isProxy: null,
      isDatacenter: null,
      isTor: null,
      isAbuser: null,
      company: null,
      asn: null,
      asnOrg: null,
      countryCode: null,
      note: e instanceof Error ? e.message : String(e),
    }
  }
}

function orBool(...vals: Array<boolean | null | undefined>): boolean | null {
  const defined = vals.filter((v): v is boolean => typeof v === 'boolean')
  if (!defined.length) return null
  return defined.some(Boolean)
}

export async function lookupIpIntel(
  env: EnvLike,
  ip: string,
  cfAsn?: number | null,
  cfOrg?: string | null,
  cfCountry?: string | null,
  cfTimezone?: string | null,
): Promise<IpIntelResult> {
  const salt = env.IP_HASH_SALT || 'dev-salt'
  const cacheKey = await cacheKeyForIp(ip, salt)
  const cached = await env.IP_CACHE.get(cacheKey, 'json')
  if (cached && typeof cached === 'object') {
    return { ...(cached as CachedIntel), source: `cache+${(cached as CachedIntel).source}`, ip }
  }

  if (isPrivateOrLocal(ip)) {
    const result: CachedIntel = {
      source: 'local',
      isVpn: null,
      isProxy: null,
      isDatacenter: null,
      isTor: null,
      isAbuser: null,
      company: null,
      asn: cfAsn ?? null,
      asnOrg: cfOrg ?? null,
      countryCode: cfCountry ?? null,
      timezone: cfTimezone ?? null,
      rawSummary: { local: true },
      sources: [
        {
          id: 'local',
          label: '本地 / 私网地址',
          ok: true,
          noKey: true,
          attribution: '跳过外部查询',
          note: '私网或回环地址不查询外部情报源',
        },
      ],
      crossCheck: {
        countryMatch: null,
        asnMatch: null,
        detail: '本地地址，无外部交叉验证',
      },
      note: '检测到本地/私网 IP，已跳过外部情报查询。',
    }
    return { ...result, ip }
  }

  const tor = await isTorExit(env.IP_CACHE, ip)
  const cfDc = heuristicDatacenter(cfOrg)

  const sources: IntelSourceStatus[] = [
    {
      id: 'cloudflare-cf',
      label: 'Cloudflare request.cf',
      ok: cfAsn != null || cfOrg != null || cfCountry != null,
      noKey: true,
      attribution: 'Cloudflare Workers 边缘字段',
      note: cfAsn != null ? `ASN ${cfAsn}` : '本地开发可能无 cf 数据',
    },
    {
      id: 'tor-bulk-exit',
      label: 'Tor 官方出口列表',
      ok: tor.ok,
      noKey: true,
      attribution: 'https://check.torproject.org/torbulkexitlist',
      note: !tor.ok
        ? tor.note || '列表不可用，无法判定'
        : tor.isTor
          ? '命中出口节点'
          : '未命中',
    },
  ]

  const apiKey = env.IPAPI_IS_KEY
  const [ipwho, proxycheck, ipapi] = await Promise.all([
    fetchIpWho(ip),
    fetchProxyCheck(ip),
    apiKey ? fetchIpapiIs(ip, apiKey) : Promise.resolve(null),
  ])

  sources.push({
    id: 'ipwho.is',
    label: 'ipwho.is（免密钥）',
    ok: ipwho.ok,
    noKey: true,
    attribution: 'https://ipwho.is/ · 免费端点允许商业使用；无 VPN/Security 字段',
    note: ipwho.ok
      ? `country=${ipwho.countryCode || '—'} ASN=${ipwho.asn ?? '—'}`
      : ipwho.note || '失败',
  })

  sources.push({
    id: 'proxycheck.io',
    label: 'proxycheck.io（免密钥）',
    ok: proxycheck.ok,
    noKey: true,
    attribution: 'https://proxycheck.io/ · 未注册 100 次/日，结果请标注来源',
    note: proxycheck.ok
      ? `proxy=${proxycheck.isProxy} type=${proxycheck.type || '—'}`
      : proxycheck.note || '失败',
  })

  if (apiKey) {
    sources.push({
      id: 'ipapi.is',
      label: 'ipapi.is（可选密钥）',
      ok: Boolean(ipapi?.ok),
      noKey: false,
      attribution: 'https://ipapi.is/',
      note: ipapi?.ok ? '已使用' : ipapi?.note || '失败',
    })
  } else {
    sources.push({
      id: 'ipapi.is',
      label: 'ipapi.is（可选密钥）',
      ok: false,
      noKey: false,
      attribution: 'https://ipapi.is/',
      note: '未配置 IPAPI_IS_KEY，已跳过',
    })
  }

  const isTor = orBool(tor.isTor, proxycheck.isTor, ipapi?.isTor)
  const isVpn = orBool(proxycheck.isVpn, ipapi?.isVpn)
  const isProxy = orBool(proxycheck.isProxy, ipapi?.isProxy)
  const isDatacenter = orBool(proxycheck.isDatacenter, ipapi?.isDatacenter, cfDc)
  const isAbuser = ipapi?.isAbuser ?? null

  const countryCode =
    ipapi?.countryCode || proxycheck.countryCode || ipwho.countryCode || cfCountry || null
  const asn = ipapi?.asn || proxycheck.asn || ipwho.asn || cfAsn || null
  const asnOrg = ipapi?.asnOrg || proxycheck.org || ipwho.org || ipwho.isp || cfOrg || null
  const timezone = ipwho.timezone || cfTimezone || null

  // Cross-check CF vs public sources (when both sides exist)
  const publicCountries = [ipwho.countryCode, proxycheck.countryCode, ipapi?.countryCode].filter(
    (x): x is string => Boolean(x),
  )
  const publicAsns = [ipwho.asn, proxycheck.asn, ipapi?.asn].filter(
    (x): x is number => typeof x === 'number',
  )

  let countryMatch: boolean | null = null
  let asnMatch: boolean | null = null
  const details: string[] = []

  if (cfCountry && publicCountries.length) {
    countryMatch = publicCountries.every((c) => c === cfCountry)
    details.push(
      countryMatch
        ? `国家一致：${cfCountry}`
        : `国家不一致：CF=${cfCountry}，公开源=${[...new Set(publicCountries)].join('/')}`,
    )
  } else if (publicCountries.length >= 2) {
    countryMatch = publicCountries.every((c) => c === publicCountries[0])
    details.push(
      countryMatch
        ? `公开源国家一致：${publicCountries[0]}`
        : `公开源国家分歧：${[...new Set(publicCountries)].join('/')}`,
    )
  }

  if (cfAsn && publicAsns.length) {
    asnMatch = publicAsns.every((a) => a === cfAsn)
    details.push(
      asnMatch
        ? `ASN 一致：${cfAsn}`
        : `ASN 不一致：CF=${cfAsn}，公开源=${[...new Set(publicAsns)].join('/')}`,
    )
  } else if (publicAsns.length >= 2) {
    asnMatch = publicAsns.every((a) => a === publicAsns[0])
    details.push(
      asnMatch
        ? `公开源 ASN 一致：${publicAsns[0]}`
        : `公开源 ASN 分歧：${[...new Set(publicAsns)].join('/')}`,
    )
  }

  if (!details.length) {
    details.push('对照数据不足（常见于本地开发无 request.cf）')
  }

  const usedSources = [
    apiKey && ipapi?.ok ? 'ipapi.is' : null,
    proxycheck.ok ? 'proxycheck.io' : null,
    ipwho.ok ? 'ipwho.is' : null,
    'cf-heuristic',
    'tor-list',
  ].filter(Boolean)

  const result: CachedIntel = {
    source: usedSources.join('+'),
    isVpn,
    isProxy,
    isDatacenter,
    isTor,
    isAbuser,
    company: asnOrg,
    asn,
    asnOrg,
    countryCode,
    timezone,
    rawSummary: {
      cf: { asn: cfAsn ?? null, org: cfOrg ?? null, country: cfCountry ?? null },
      ipwho: ipwho.ok
        ? { countryCode: ipwho.countryCode, asn: ipwho.asn, org: ipwho.org }
        : { error: ipwho.note },
      proxycheck: proxycheck.ok
        ? {
            proxy: proxycheck.isProxy,
            vpn: proxycheck.isVpn,
            tor: proxycheck.isTor,
            type: proxycheck.type,
            asn: proxycheck.asn,
          }
        : { error: proxycheck.note },
      ipapi: ipapi
        ? ipapi.ok
          ? {
              is_vpn: ipapi.isVpn,
              is_proxy: ipapi.isProxy,
              is_datacenter: ipapi.isDatacenter,
              is_tor: ipapi.isTor,
            }
          : { error: ipapi.note }
        : { skipped: true },
      torFromOfficialList: tor.isTor,
      torListOk: tor.ok,
      heuristicDatacenter: cfDc,
    },
    sources,
    crossCheck: {
      countryMatch,
      asnMatch,
      detail: details.join('；'),
    },
    note: apiKey
      ? '已交叉验证：可选 ipapi.is + 免密钥 proxycheck.io / ipwho.is + Cloudflare 启发式 + Tor 出口列表。'
      : '未配置 IPAPI_IS_KEY：使用免密钥 proxycheck.io / ipwho.is + Cloudflare ASN 启发式 + Tor 官方出口列表。住宅代理识别仍有限。',
  }

  // KV 仅存汇总，不含明文 IP
  await env.IP_CACHE.put(cacheKey, JSON.stringify(result), { expirationTtl: 60 * 60 })
  return { ...result, ip }
}
