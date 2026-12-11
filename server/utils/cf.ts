import { isPrivateOrLocal } from '../services/ipIntel'

type CfLike = {
  country?: string
  city?: string
  region?: string
  regionCode?: string
  continent?: string
  postalCode?: string
  metroCode?: string
  latitude?: string
  longitude?: string
  timezone?: string
  asn?: number
  asOrganization?: string
  colo?: string
  tlsVersion?: string
  tlsCipher?: string
  tlsClientCiphersSha1?: string | ArrayBuffer
  tlsClientExtensionsSha1?: string | ArrayBuffer
  tlsClientExtensionsSha1Le?: string | ArrayBuffer
  tlsClientHelloLength?: string | number
  tlsClientRandom?: string | ArrayBuffer
  httpProtocol?: string
  clientTcpRtt?: number
  clientQuicRtt?: number
  clientAcceptEncoding?: string
  requestPriority?: string
}

function asString(v: unknown): string | null {
  if (typeof v === 'string') return v
  return null
}

function asNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v)
  return null
}

/**
 * 本地 wrangler / Vite 插件会注入模拟 request.cf（常见固定时区等）。
 * 生产边缘总会带 CF-Ray；私网/回环地址上的 geo 也不应视为真实。
 */
export function isSimulatedCf(request: Request, ip: string): boolean {
  if (isPrivateOrLocal(ip)) return true
  if (!request.headers.get('cf-ray')) return true
  return false
}

/** Extract useful request.cf fields available on all plans. */
export function extractCf(
  cf: CfProperties | undefined,
  options?: { simulated?: boolean },
) {
  const simulated = Boolean(options?.simulated)

  if (!cf) {
    return {
      available: false as const,
      simulated,
      note: simulated
        ? '本地开发环境未提供真实 request.cf（或仅有模拟数据），不参与地理位置评分。'
        : 'request.cf 不可用；部署到 Cloudflare 后更准确。',
    }
  }

  const c = cf as CfLike

  const ciphers = asString(c.tlsClientCiphersSha1)
  const extensions = asString(c.tlsClientExtensionsSha1)
  const extensionsLe = asString(c.tlsClientExtensionsSha1Le)
  const helloLen = asNumber(c.tlsClientHelloLength)

  const tlsFeatureParts = [
    c.tlsVersion,
    c.tlsCipher,
    ciphers ?? undefined,
    extensions ?? undefined,
    helloLen != null ? String(helloLen) : undefined,
  ].filter(Boolean)

  if (simulated) {
    return {
      available: false as const,
      simulated: true as const,
      note: '本地开发环境中的 request.cf 为模拟数据，不作为真实地理位置/ASN，也不参与一致性评分。',
      sample: {
        geo: {
          country: c.country ?? null,
          city: c.city ?? null,
          region: c.region ?? null,
          timezone: c.timezone ?? null,
        },
        network: {
          asn: c.asn ?? null,
          asOrganization: c.asOrganization ?? null,
          colo: c.colo ?? null,
        },
      },
    }
  }

  return {
    available: true as const,
    simulated: false as const,
    geo: {
      country: c.country ?? null,
      city: c.city ?? null,
      region: c.region ?? null,
      regionCode: c.regionCode ?? null,
      continent: c.continent ?? null,
      postalCode: c.postalCode ?? null,
      metroCode: c.metroCode ?? null,
      latitude: c.latitude ?? null,
      longitude: c.longitude ?? null,
      timezone: c.timezone ?? null,
    },
    network: {
      asn: c.asn ?? null,
      asOrganization: c.asOrganization ?? null,
      colo: c.colo ?? null,
      httpProtocol: c.httpProtocol ?? null,
      clientTcpRtt: c.clientTcpRtt ?? null,
      clientQuicRtt: c.clientQuicRtt ?? null,
      clientAcceptEncoding: c.clientAcceptEncoding ?? null,
      requestPriority: c.requestPriority ?? null,
    },
    tls: {
      version: c.tlsVersion ?? null,
      cipher: c.tlsCipher ?? null,
      clientCiphersSha1: ciphers,
      clientExtensionsSha1: extensions,
      clientExtensionsSha1Le: extensionsLe,
      clientHelloLength: helloLen,
      featureDigest: tlsFeatureParts.length ? tlsFeatureParts.join('|') : null,
      note: '此 TLS 特征摘要由 tlsVersion / tlsCipher / tlsClientCiphersSha1 / tlsClientExtensionsSha1 / tlsClientHelloLength 组成，不等同于 JA3/JA4（后者需要 Bot Management Enterprise）。',
      ja3Available: false,
      ja4Available: false,
    },
  }
}

const PROXY_HEADERS = [
  'via',
  'x-forwarded-for',
  'forwarded',
  'x-real-ip',
  'x-forwarded-host',
  'x-forwarded-proto',
  'cf-connecting-ip',
  'true-client-ip',
  'x-client-ip',
  'x-originating-ip',
] as const

export function extractHeaders(request: Request) {
  const interesting = [
    'user-agent',
    'accept',
    'accept-language',
    'accept-encoding',
    'sec-ch-ua',
    'sec-ch-ua-mobile',
    'sec-ch-ua-platform',
    'sec-ch-ua-full-version-list',
    'sec-ch-ua-arch',
    'sec-ch-ua-bitness',
    'sec-ch-ua-model',
    'sec-fetch-site',
    'sec-fetch-mode',
    'sec-fetch-dest',
    'sec-fetch-user',
    'dnt',
    'sec-gpc',
    'referer',
    'origin',
    'host',
    'connection',
    'upgrade-insecure-requests',
  ]

  const headers: Record<string, string> = {}
  for (const name of interesting) {
    const v = request.headers.get(name)
    if (v) headers[name] = v
  }

  const proxyHeaders: Record<string, string> = {}
  for (const name of PROXY_HEADERS) {
    const v = request.headers.get(name)
    if (v) proxyHeaders[name] = v
  }

  return { headers, proxyHeaders }
}
