import type { CollectorResult } from '@/collectors/types'

export type ConsistencyCheck = {
  key: string
  label: string
  status: 'pass' | 'warn' | 'fail' | 'unknown'
  detail: string
}

export type ConsistencyReport = {
  score: number
  checks: ConsistencyCheck[]
}

type NetworkResponse = {
  ip?: string
  cf?: {
    available?: boolean
    geo?: { country?: string | null; timezone?: string | null }
    network?: { asOrganization?: string | null }
  }
  headers?: Record<string, string>
  intel?: {
    isVpn?: boolean | null
    isProxy?: boolean | null
    isDatacenter?: boolean | null
    isTor?: boolean | null
  }
}

function getValue<T>(results: CollectorResult[], key: string): T | null {
  const r = results.find((x) => x.key === key)
  return (r?.status === 'ok' ? (r.value as T) : null) ?? null
}

/** Rough language-to-country affinity (MVP heuristic). */
const LANG_COUNTRY: Record<string, string[]> = {
  zh: ['CN', 'TW', 'HK', 'SG', 'MO'],
  'zh-CN': ['CN', 'SG'],
  'zh-TW': ['TW'],
  'zh-HK': ['HK'],
  en: ['US', 'GB', 'AU', 'CA', 'NZ', 'IE', 'SG', 'IN', 'PH'],
  ja: ['JP'],
  ko: ['KR'],
  ru: ['RU', 'BY', 'KZ'],
  de: ['DE', 'AT', 'CH'],
  fr: ['FR', 'BE', 'CH', 'CA'],
  es: ['ES', 'MX', 'AR', 'CO', 'CL'],
  pt: ['PT', 'BR'],
}

export function evaluateConsistency(
  results: CollectorResult[],
  network: NetworkResponse | null,
): ConsistencyReport {
  const checks: ConsistencyCheck[] = []

  const tz = getValue<{ intlTimezone?: string | null; dateTimezoneOffsetMinutes?: number }>(
    results,
    'timezone',
  )
  const lang = getValue<{ navigatorLanguage?: string; navigatorLanguages?: string[] }>(
    results,
    'language',
  )
  const nav = getValue<{ userAgent?: string; platform?: string; webdriver?: boolean }>(
    results,
    'navigator',
  )
  const hints = getValue<{
    supported?: boolean
    platform?: string | null
    mobile?: boolean | null
    highEntropy?: Record<string, unknown> | null
  }>(results, 'clientHints')
  const webrtc = getValue<{ publicIps?: string[]; localHosts?: string[] }>(results, 'webrtc')
  const automation = getValue<{
    webdriver?: boolean
    headlessUa?: boolean
    functionToStringTampered?: boolean
    seleniumHints?: string[]
  }>(results, 'automation')

  // 1. Timezone vs IP timezone
  const ipTz = network?.cf?.geo?.timezone ?? null
  if (tz?.intlTimezone && ipTz) {
    const pass = tz.intlTimezone === ipTz
    checks.push({
      key: 'tz_vs_ip',
      label: '浏览器时区 vs IP 时区',
      status: pass ? 'pass' : 'warn',
      detail: pass
        ? `一致：${tz.intlTimezone}`
        : `浏览器=${tz.intlTimezone}，IP=${ipTz}`,
    })
  } else {
    checks.push({
      key: 'tz_vs_ip',
      label: '浏览器时区 vs IP 时区',
      status: 'unknown',
      detail: !ipTz ? '服务端未提供 IP 时区（本地开发常见）' : '浏览器时区不可用',
    })
  }

  // 2. Language vs IP country
  const country = network?.cf?.geo?.country ?? null
  const primaryLang = lang?.navigatorLanguage || lang?.navigatorLanguages?.[0] || null
  if (primaryLang && country) {
    const base = primaryLang.split('-')[0] ?? primaryLang
    const allowed =
      LANG_COUNTRY[primaryLang] || (base ? LANG_COUNTRY[base] : undefined) || null
    if (allowed) {
      const pass = allowed.includes(country)
      checks.push({
        key: 'lang_vs_country',
        label: '语言 vs IP 国家',
        status: pass ? 'pass' : 'warn',
        detail: pass
          ? `${primaryLang} 与 ${country} 相符`
          : `语言=${primaryLang}，国家=${country}（可能正常，仅供参考）`,
      })
    } else {
      checks.push({
        key: 'lang_vs_country',
        label: '语言 vs IP 国家',
        status: 'unknown',
        detail: `无对照表：${primaryLang} / ${country}`,
      })
    }
  } else {
    checks.push({
      key: 'lang_vs_country',
      label: '语言 vs IP 国家',
      status: 'unknown',
      detail: '缺少语言或国家信息',
    })
  }

  // 3. WebRTC IP vs access IP
  const accessIp = network?.ip ?? null
  if (webrtc && accessIp) {
    const publics = webrtc.publicIps || []
    if (publics.length === 0) {
      checks.push({
        key: 'webrtc_vs_ip',
        label: 'WebRTC IP vs 访问 IP',
        status: 'unknown',
        detail: '未收集到 srflx 公网 IP（可能被禁用或网络限制）',
      })
    } else if (publics.includes(accessIp)) {
      checks.push({
        key: 'webrtc_vs_ip',
        label: 'WebRTC IP vs 访问 IP',
        status: 'pass',
        detail: `一致：${accessIp}`,
      })
    } else {
      checks.push({
        key: 'webrtc_vs_ip',
        label: 'WebRTC IP vs 访问 IP',
        status: 'fail',
        detail: `WebRTC 公网 IP=${publics.join(', ')}，访问 IP=${accessIp}`,
      })
    }
  } else {
    checks.push({
      key: 'webrtc_vs_ip',
      label: 'WebRTC IP vs 访问 IP',
      status: 'unknown',
      detail: 'WebRTC 或网络信息不可用',
    })
  }

  // 4. UA vs Client Hints platform
  if (hints?.supported && hints.platform && nav?.userAgent) {
    const ua = nav.userAgent.toLowerCase()
    const platform = String(hints.platform).toLowerCase()
    let expectOk = true
    if (platform.includes('windows') && !ua.includes('windows')) expectOk = false
    if (platform.includes('mac') && !/(mac os|macintosh)/.test(ua)) expectOk = false
    if (platform.includes('linux') && !ua.includes('linux') && !ua.includes('android')) expectOk = false
    if (platform.includes('android') && !ua.includes('android')) expectOk = false
    if (platform.includes('ios') && !/(iphone|ipad|ios)/.test(ua)) expectOk = false
    checks.push({
      key: 'ua_vs_ch',
      label: 'UA vs Client Hints',
      status: expectOk ? 'pass' : 'fail',
      detail: expectOk
        ? `平台一致：${hints.platform}`
        : `Client Hints 平台=${hints.platform}，UA=${nav.userAgent.slice(0, 80)}…`,
    })
  } else {
    checks.push({
      key: 'ua_vs_ch',
      label: 'UA vs Client Hints',
      status: 'unknown',
      detail: hints?.supported === false ? '浏览器不支持 Client Hints' : '缺少对比数据',
    })
  }

  // 5. Automation
  const autoFail =
    automation?.webdriver ||
    automation?.headlessUa ||
    (automation?.seleniumHints && automation.seleniumHints.length > 0)
  checks.push({
    key: 'automation',
    label: '自动化 / WebDriver',
    status: autoFail ? 'fail' : automation?.functionToStringTampered ? 'warn' : 'pass',
    detail: autoFail
      ? `检测到：${[...(automation?.seleniumHints || []), automation?.headlessUa ? 'Headless UA' : '']
          .filter(Boolean)
          .join(', ')}`
      : automation?.functionToStringTampered
        ? 'Function.prototype.toString 可能被篡改'
        : '未发现明显自动化痕迹',
  })

  // 6. Proxy / VPN / Tor / DC flags
  const intel = network?.intel
  if (intel) {
    const flags = [
      intel.isTor ? 'Tor' : null,
      intel.isVpn ? 'VPN' : null,
      intel.isProxy ? '代理' : null,
      intel.isDatacenter ? '机房 IP' : null,
    ].filter(Boolean)
    checks.push({
      key: 'ip_flags',
      label: 'IP 情报标记',
      status: flags.length ? 'warn' : 'pass',
      detail: flags.length ? flags.join('、') : '未发现 VPN/代理/Tor/机房标记（或情报源不可用）',
    })
  }

  // Score
  let score = 100
  for (const c of checks) {
    if (c.status === 'fail') score -= 20
    else if (c.status === 'warn') score -= 8
    else if (c.status === 'unknown') score -= 2
  }
  score = Math.max(0, Math.min(100, score))

  return { score, checks }
}
