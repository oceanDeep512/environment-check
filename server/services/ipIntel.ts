import { isTorExit } from './tor'

export type IpIntelResult = {
  source: 'ipapi.is' | 'cf-only' | 'cache'
  ip: string
  isVpn: boolean | null
  isProxy: boolean | null
  isDatacenter: boolean | null
  isTor: boolean | null
  isAbuser: boolean | null
  company: string | null
  asn: number | null
  asnOrg: string | null
  countryCode: string | null
  rawSummary: Record<string, unknown>
  note?: string
}

type EnvLike = {
  IP_CACHE: KVNamespace
  IPAPI_IS_KEY?: string
}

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
  ]
  return keywords.some((k) => s.includes(k))
}

export async function lookupIpIntel(
  env: EnvLike,
  ip: string,
  cfAsn?: number | null,
  cfOrg?: string | null,
  cfCountry?: string | null,
): Promise<IpIntelResult> {
  const cacheKey = `ipintel:${ip}`
  const cached = await env.IP_CACHE.get(cacheKey, 'json')
  if (cached && typeof cached === 'object') {
    return { ...(cached as IpIntelResult), source: 'cache' }
  }

  const tor = await isTorExit(env.IP_CACHE, ip)

  const apiKey = env.IPAPI_IS_KEY
  if (apiKey) {
    try {
      const url = new URL(`https://api.ipapi.is/`)
      url.searchParams.set('q', ip)
      url.searchParams.set('key', apiKey)
      const res = await fetch(url.toString(), {
        headers: { Accept: 'application/json' },
        cf: { cacheTtl: 0 },
      } as RequestInit)
      if (res.ok) {
        const data = (await res.json()) as Record<string, unknown>
        const company =
          data.company && typeof data.company === 'object'
            ? ((data.company as Record<string, unknown>).name as string | undefined) ?? null
            : null
        const asnObj =
          data.asn && typeof data.asn === 'object' ? (data.asn as Record<string, unknown>) : null
        const result: IpIntelResult = {
          source: 'ipapi.is',
          ip,
          isVpn: Boolean(data.is_vpn),
          isProxy: Boolean(data.is_proxy),
          isDatacenter: Boolean(data.is_datacenter),
          isTor: Boolean(data.is_tor) || tor.isTor,
          isAbuser: Boolean(data.is_abuser),
          company,
          asn: typeof asnObj?.asn === 'number' ? asnObj.asn : (cfAsn ?? null),
          asnOrg: typeof asnObj?.org === 'string' ? asnObj.org : (cfOrg ?? null),
          countryCode:
            data.location && typeof data.location === 'object'
              ? ((data.location as Record<string, unknown>).country_code as string | undefined) ??
                cfCountry ??
                null
              : (cfCountry ?? null),
          rawSummary: {
            is_vpn: data.is_vpn,
            is_proxy: data.is_proxy,
            is_datacenter: data.is_datacenter,
            is_tor: data.is_tor,
            is_abuser: data.is_abuser,
          },
        }
        await env.IP_CACHE.put(cacheKey, JSON.stringify(result), { expirationTtl: 60 * 60 * 24 })
        return result
      }
    } catch {
      // fall through to cf-only
    }
  }

  const result: IpIntelResult = {
    source: 'cf-only',
    ip,
    isVpn: null,
    isProxy: null,
    isDatacenter: heuristicDatacenter(cfOrg),
    isTor: tor.isTor,
    isAbuser: null,
    company: cfOrg ?? null,
    asn: cfAsn ?? null,
    asnOrg: cfOrg ?? null,
    countryCode: cfCountry ?? null,
    rawSummary: {
      heuristicDatacenter: heuristicDatacenter(cfOrg),
      torFromOfficialList: tor.isTor,
    },
    note: apiKey
      ? 'ipapi.is 请求失败，已降级为 Cloudflare ASN/组织启发式 + Tor 官方出口列表。'
      : '未配置 IPAPI_IS_KEY，已降级为 Cloudflare ASN/组织启发式 + Tor 官方出口列表。住宅代理等精细标记不可用。',
  }

  // Cache degraded results briefly to avoid hammering Tor refresh
  await env.IP_CACHE.put(cacheKey, JSON.stringify(result), { expirationTtl: 60 * 60 })
  return result
}
