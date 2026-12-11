import type { CollectorResult } from '@/collectors/types'

export type ConsistencyStatus = 'pass' | 'warn' | 'fail' | 'unknown'

export type ConsistencyCheck = {
  key: string
  label: string
  status: ConsistencyStatus
  detail: string
  /** 满分权重（公开） */
  weight: number
  /** 本项实际扣分 */
  penalty: number
}

export type ScoreRule = {
  key: string
  label: string
  weight: number
  description: string
  failFactor: number
  warnFactor: number
  unknownFactor: number
}

export type ConsistencyReport = {
  score: number
  checks: ConsistencyCheck[]
  rules: ScoreRule[]
  maxWeight: number
}

type NetworkResponse = {
  ip?: string
  cf?: {
    available?: boolean
    simulated?: boolean
    geo?: { country?: string | null; timezone?: string | null }
    network?: { asOrganization?: string | null; asn?: number | null }
    note?: string
  }
  headers?: Record<string, string>
  intel?: {
    isVpn?: boolean | null
    isProxy?: boolean | null
    isDatacenter?: boolean | null
    isTor?: boolean | null
    sources?: { id: string; ok: boolean; note?: string }[]
    crossCheck?: {
      countryMatch?: boolean | null
      asnMatch?: boolean | null
      detail?: string
    }
  }
}

/** 公开评分规则与权重（总和用于归一化到 0–100） */
export const SCORE_RULES: ScoreRule[] = [
  {
    key: 'tz_vs_ip',
    label: '浏览器时区 vs IP 时区',
    weight: 10,
    description: 'Intl 时区与边缘 geo.timezone 是否一致',
    failFactor: 1,
    warnFactor: 0.45,
    unknownFactor: 0.1,
  },
  {
    key: 'lang_vs_country',
    label: '语言 vs IP 国家',
    weight: 6,
    description: '语言与 IP 国家亲和性（启发式）',
    failFactor: 1,
    warnFactor: 0.4,
    unknownFactor: 0.1,
  },
  {
    key: 'webrtc_vs_ip',
    label: 'WebRTC IP vs 访问 IP',
    weight: 14,
    description: 'srflx 公网 IP 是否与访问 IP 一致',
    failFactor: 1,
    warnFactor: 0.4,
    unknownFactor: 0.1,
  },
  {
    key: 'ua_vs_ch',
    label: 'UA vs Client Hints',
    weight: 10,
    description: 'User-Agent 与 Client Hints 平台是否矛盾',
    failFactor: 1,
    warnFactor: 0.4,
    unknownFactor: 0.1,
  },
  {
    key: 'automation',
    label: '自动化 / WebDriver',
    weight: 12,
    description: 'webdriver、无头 UA、Selenium 痕迹',
    failFactor: 1,
    warnFactor: 0.35,
    unknownFactor: 0.1,
  },
  {
    key: 'native_integrity',
    label: '原生函数完整性',
    weight: 12,
    description: '关键 API toString 是否仍含 [native code]',
    failFactor: 1,
    warnFactor: 0.5,
    unknownFactor: 0.1,
  },
  {
    key: 'canvas_stability',
    label: 'Canvas 多次测量稳定性',
    weight: 8,
    description: '连续三次 Canvas 哈希是否一致',
    failFactor: 1,
    warnFactor: 0.5,
    unknownFactor: 0.15,
  },
  {
    key: 'audio_stability',
    label: '音频多次测量稳定性',
    weight: 8,
    description: '连续两次 OfflineAudio 测量是否一致',
    failFactor: 1,
    warnFactor: 0.5,
    unknownFactor: 0.15,
  },
  {
    key: 'scope_consistency',
    label: '主页面 / iframe / Worker 一致性',
    weight: 12,
    description: '三方 navigator 关键字段是否一致',
    failFactor: 1,
    warnFactor: 0.4,
    unknownFactor: 0.15,
  },
  {
    key: 'ip_flags',
    label: 'IP 情报标记',
    weight: 8,
    description: 'VPN / 代理 / Tor / 机房标记',
    failFactor: 1,
    warnFactor: 0.5,
    unknownFactor: 0.1,
  },
  {
    key: 'ip_crosscheck',
    label: 'IP 多源交叉验证',
    weight: 6,
    description: 'Cloudflare 与公开情报源的国家/ASN 是否一致',
    failFactor: 1,
    warnFactor: 0.45,
    unknownFactor: 0.1,
  },
]

const RULE_BY_KEY = Object.fromEntries(SCORE_RULES.map((r) => [r.key, r])) as Record<
  string,
  ScoreRule
>

function getValue<T>(results: CollectorResult[], key: string): T | null {
  const r = results.find((x) => x.key === key)
  return (r?.status === 'ok' ? (r.value as T) : null) ?? null
}

function getResult(results: CollectorResult[], key: string) {
  return results.find((x) => x.key === key) ?? null
}

function penaltyFor(status: ConsistencyStatus, rule: ScoreRule): number {
  if (status === 'pass') return 0
  if (status === 'fail') return rule.weight * rule.failFactor
  if (status === 'warn') return rule.weight * rule.warnFactor
  return rule.weight * rule.unknownFactor
}

function pushCheck(
  checks: ConsistencyCheck[],
  key: string,
  status: ConsistencyStatus,
  detail: string,
) {
  const rule = RULE_BY_KEY[key]
  if (!rule) return
  checks.push({
    key,
    label: rule.label,
    status,
    detail,
    weight: rule.weight,
    penalty: Math.round(penaltyFor(status, rule) * 10) / 10,
  })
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
  const integrity = getValue<{
    native?: { status?: string; tamperedCount?: number }
    canvasStability?: { status?: string; detail?: string }
    audioStability?: { status?: string; detail?: string }
    scopes?: { status?: string; detail?: string; inconsistentFields?: string[] }
  }>(results, 'integrity')
  const integrityResult = getResult(results, 'integrity')

  // 1. Timezone vs IP timezone（本地模拟 request.cf 不参与）
  const cfSimulated = Boolean(network?.cf?.simulated)
  const ipTz =
    !cfSimulated && network?.cf?.available ? (network.cf.geo?.timezone ?? null) : null
  if (cfSimulated) {
    pushCheck(
      checks,
      'tz_vs_ip',
      'unknown',
      '本地模拟 request.cf，不参与时区一致性评分',
    )
  } else if (tz?.intlTimezone && ipTz) {
    const pass = tz.intlTimezone === ipTz
    pushCheck(
      checks,
      'tz_vs_ip',
      pass ? 'pass' : 'warn',
      pass ? `一致：${tz.intlTimezone}` : `浏览器=${tz.intlTimezone}，IP=${ipTz}`,
    )
  } else {
    pushCheck(
      checks,
      'tz_vs_ip',
      'unknown',
      !ipTz ? '服务端未提供真实 IP 时区（本地开发常见）' : '浏览器时区不可用',
    )
  }

  // 2. Language vs IP country
  const country =
    !cfSimulated && network?.cf?.available ? (network.cf.geo?.country ?? null) : null
  const primaryLang = lang?.navigatorLanguage || lang?.navigatorLanguages?.[0] || null
  if (cfSimulated) {
    pushCheck(
      checks,
      'lang_vs_country',
      'unknown',
      '本地模拟 request.cf，不参与语言/国家一致性评分',
    )
  } else if (primaryLang && country) {
    const base = primaryLang.split('-')[0] ?? primaryLang
    const allowed =
      LANG_COUNTRY[primaryLang] || (base ? LANG_COUNTRY[base] : undefined) || null
    if (allowed) {
      const pass = allowed.includes(country)
      pushCheck(
        checks,
        'lang_vs_country',
        pass ? 'pass' : 'warn',
        pass
          ? `${primaryLang} 与 ${country} 相符`
          : `语言=${primaryLang}，国家=${country}（可能正常，仅供参考）`,
      )
    } else {
      pushCheck(checks, 'lang_vs_country', 'unknown', `无对照表：${primaryLang} / ${country}`)
    }
  } else {
    pushCheck(checks, 'lang_vs_country', 'unknown', '缺少语言或国家信息')
  }

  // 3. WebRTC IP vs access IP
  const accessIp = network?.ip ?? null
  if (webrtc && accessIp) {
    const publics = webrtc.publicIps || []
    if (publics.length === 0) {
      pushCheck(
        checks,
        'webrtc_vs_ip',
        'unknown',
        '未收集到 srflx 公网 IP（可能被禁用或网络限制）',
      )
    } else if (publics.includes(accessIp)) {
      pushCheck(checks, 'webrtc_vs_ip', 'pass', `一致：${accessIp}`)
    } else {
      pushCheck(
        checks,
        'webrtc_vs_ip',
        'fail',
        `WebRTC 公网 IP=${publics.join(', ')}，访问 IP=${accessIp}`,
      )
    }
  } else {
    pushCheck(checks, 'webrtc_vs_ip', 'unknown', 'WebRTC 或网络信息不可用')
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
    pushCheck(
      checks,
      'ua_vs_ch',
      expectOk ? 'pass' : 'fail',
      expectOk
        ? `平台一致：${hints.platform}`
        : `Client Hints 平台=${hints.platform}，UA=${nav.userAgent.slice(0, 80)}…`,
    )
  } else {
    pushCheck(
      checks,
      'ua_vs_ch',
      'unknown',
      hints?.supported === false ? '浏览器不支持 Client Hints' : '缺少对比数据',
    )
  }

  // 5. Automation
  if (!automation) {
    pushCheck(checks, 'automation', 'unknown', '自动化检测模块不可用')
  } else {
    const autoFail =
      automation.webdriver ||
      automation.headlessUa ||
      (automation.seleniumHints && automation.seleniumHints.length > 0)
    pushCheck(
      checks,
      'automation',
      autoFail ? 'fail' : automation.functionToStringTampered ? 'warn' : 'pass',
      autoFail
        ? `检测到：${[...(automation.seleniumHints || []), automation.headlessUa ? 'Headless UA' : '']
            .filter(Boolean)
            .join(', ')}`
        : automation.functionToStringTampered
          ? 'Function.prototype.toString 可能被篡改'
          : '未发现明显自动化痕迹',
    )
  }

  // 6. Native integrity
  if (integrityResult?.status !== 'ok' || !integrity) {
    pushCheck(
      checks,
      'native_integrity',
      integrityResult?.status === 'timeout' || integrityResult?.status === 'error' ? 'unknown' : 'unknown',
      integrityResult?.error || '谎言/篡改模块不可用',
    )
  } else if (integrity.native?.status === 'fail') {
    pushCheck(
      checks,
      'native_integrity',
      'fail',
      `有 ${integrity.native.tamperedCount ?? '?'} 个原生函数疑似被改写`,
    )
  } else {
    pushCheck(checks, 'native_integrity', 'pass', '关键原生函数 toString 正常')
  }

  // 7. Canvas stability
  if (!integrity?.canvasStability) {
    pushCheck(checks, 'canvas_stability', 'unknown', 'Canvas 稳定性未测')
  } else if (integrity.canvasStability.status === 'stable') {
    pushCheck(checks, 'canvas_stability', 'pass', integrity.canvasStability.detail || '稳定')
  } else if (integrity.canvasStability.status === 'unstable') {
    pushCheck(checks, 'canvas_stability', 'fail', integrity.canvasStability.detail || '不稳定')
  } else {
    pushCheck(checks, 'canvas_stability', 'unknown', integrity.canvasStability.detail || '测量失败')
  }

  // 8. Audio stability
  if (!integrity?.audioStability) {
    pushCheck(checks, 'audio_stability', 'unknown', '音频稳定性未测')
  } else if (integrity.audioStability.status === 'stable') {
    pushCheck(checks, 'audio_stability', 'pass', integrity.audioStability.detail || '稳定')
  } else if (integrity.audioStability.status === 'unstable') {
    pushCheck(checks, 'audio_stability', 'fail', integrity.audioStability.detail || '不稳定')
  } else if (integrity.audioStability.status === 'unsupported') {
    pushCheck(checks, 'audio_stability', 'unknown', '浏览器不支持 OfflineAudioContext')
  } else {
    pushCheck(checks, 'audio_stability', 'unknown', integrity.audioStability.detail || '测量失败')
  }

  // 9. Scope consistency
  if (!integrity?.scopes) {
    pushCheck(checks, 'scope_consistency', 'unknown', '作用域一致性未测')
  } else if (integrity.scopes.status === 'pass') {
    pushCheck(checks, 'scope_consistency', 'pass', integrity.scopes.detail || '一致')
  } else if (integrity.scopes.status === 'fail') {
    pushCheck(checks, 'scope_consistency', 'fail', integrity.scopes.detail || '不一致')
  } else if (integrity.scopes.status === 'partial') {
    pushCheck(checks, 'scope_consistency', 'warn', integrity.scopes.detail || '部分作用域不可用')
  } else {
    pushCheck(checks, 'scope_consistency', 'unknown', integrity.scopes.detail || '检测失败')
  }

  // 10. Proxy / VPN / Tor / DC flags
  // 仅当全部标记显式为 false 才算通过；任意 true → 警告；存在 null（未知）且无 true → 未知
  const intel = network?.intel
  if (intel) {
    const flagEntries: { label: string; value: boolean | null | undefined }[] = [
      { label: 'Tor', value: intel.isTor },
      { label: 'VPN', value: intel.isVpn },
      { label: '代理', value: intel.isProxy },
      { label: '机房 IP', value: intel.isDatacenter },
    ]
    const positives = flagEntries.filter((f) => f.value === true).map((f) => f.label)
    const unknowns = flagEntries.filter((f) => f.value == null).map((f) => f.label)
    const allExplicitFalse = flagEntries.every((f) => f.value === false)
    const sources = intel.sources || []
    const threatSourcesFailed =
      sources.length > 0 &&
      sources
        .filter((s) => s.id === 'proxycheck.io' || s.id === 'ipapi.is' || s.id === 'tor-bulk-exit')
        .every((s) => !s.ok)

    if (positives.length) {
      const detail =
        unknowns.length > 0
          ? `${positives.join('、')}；另有未知：${unknowns.join('、')}`
          : positives.join('、')
      pushCheck(checks, 'ip_flags', 'warn', detail)
    } else if (allExplicitFalse) {
      pushCheck(checks, 'ip_flags', 'pass', '未发现 VPN/代理/Tor/机房标记')
    } else if (threatSourcesFailed || unknowns.length === flagEntries.length) {
      pushCheck(
        checks,
        'ip_flags',
        'unknown',
        threatSourcesFailed && unknowns.length === flagEntries.length
          ? '威胁情报源不可用，无法判定 VPN/代理/Tor/机房标记'
          : `VPN/代理/Tor/机房标记不可用或未知：${unknowns.join('、') || '全部'}`,
      )
    } else {
      pushCheck(
        checks,
        'ip_flags',
        'unknown',
        `部分标记未知（${unknowns.join('、')}），不能视为通过`,
      )
    }
  } else {
    pushCheck(checks, 'ip_flags', 'unknown', '无 IP 情报')
  }

  // 11. IP cross-check
  const cross = intel?.crossCheck
  if (cross && (cross.countryMatch != null || cross.asnMatch != null)) {
    if (cross.countryMatch === false || cross.asnMatch === false) {
      pushCheck(
        checks,
        'ip_crosscheck',
        cross.countryMatch === false && cross.asnMatch === false ? 'fail' : 'warn',
        cross.detail || '多源交叉验证存在差异',
      )
    } else {
      pushCheck(checks, 'ip_crosscheck', 'pass', cross.detail || '多源国家/ASN 一致')
    }
  } else {
    pushCheck(
      checks,
      'ip_crosscheck',
      'unknown',
      cross?.detail || '公开情报源不可用或本地开发无足够对照',
    )
  }

  const maxWeight = SCORE_RULES.reduce((s, r) => s + r.weight, 0)
  const totalPenalty = checks.reduce((s, c) => s + c.penalty, 0)
  const score = Math.max(0, Math.min(100, Math.round(100 - (totalPenalty / maxWeight) * 100)))

  return { score, checks, rules: SCORE_RULES, maxWeight }
}
