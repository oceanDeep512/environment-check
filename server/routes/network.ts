import { Hono } from 'hono'
import { extractCf, extractHeaders, isSimulatedCf } from '../utils/cf'
import { lookupIpIntel } from '../services/ipIntel'

type Bindings = {
  DB: D1Database
  IP_CACHE: KVNamespace
  IP_HASH_SALT: string
  IPAPI_IS_KEY?: string
}

export const networkRoutes = new Hono<{ Bindings: Bindings }>()

networkRoutes.get('/network', async (c) => {
  const ip =
    c.req.header('CF-Connecting-IP') ||
    c.req.header('x-real-ip') ||
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
    '127.0.0.1'

  const simulated = isSimulatedCf(c.req.raw, ip)
  const cf = extractCf(c.req.raw.cf, { simulated })
  const { headers, proxyHeaders } = extractHeaders(c.req.raw)

  // 模拟 cf 不参与情报交叉与评分；仅真实边缘字段传入
  const geo = cf.available ? cf.geo : null
  const network = cf.available ? cf.network : null

  const intel = await lookupIpIntel(
    c.env,
    ip,
    network?.asn ?? null,
    network?.asOrganization ?? null,
    geo?.country ?? null,
    geo?.timezone ?? null,
  )

  // Encourage Client Hints on subsequent requests
  c.header(
    'Accept-CH',
    'Sec-CH-UA, Sec-CH-UA-Mobile, Sec-CH-UA-Platform, Sec-CH-UA-Full-Version-List, Sec-CH-UA-Arch, Sec-CH-UA-Bitness, Sec-CH-UA-Model',
  )
  c.header('Critical-CH', 'Sec-CH-UA, Sec-CH-UA-Mobile, Sec-CH-UA-Platform')

  return c.json({
    ok: true,
    ip,
    cf,
    headers,
    proxyHeaders,
    intel,
    dataSources: intel.sources,
    comingSoon: [
      {
        key: 'ja3_ja4',
        title: 'JA3 / JA4',
        reason: '需要购买了 Bot Management 的 Enterprise 套餐，或自建 TLS 终止服务。免费 Workers 做不到。',
      },
      {
        key: 'tcp_ip',
        title: 'TCP/IP 指纹（TTL / MTU / 窗口等）',
        reason: 'Workers 看不到原始数据包，需要额外服务器。本站未实现。',
      },
      {
        key: 'http2_frames',
        title: 'HTTP/2 帧级指纹',
        reason: 'Workers 只能拿到协议版本和部分优先级信息，无法解析帧序列。本站未实现。',
      },
      {
        key: 'quic',
        title: 'QUIC / HTTP/3 传输指纹',
        reason: 'Workers 无法解析 QUIC 握手参数。本站未实现。',
      },
      {
        key: 'dns_leak',
        title: 'DNS 泄漏检测',
        reason: '需要自建权威 DNS（VPS）或第三方服务。本站未实现。',
      },
    ],
    generatedAt: Date.now(),
  })
})
