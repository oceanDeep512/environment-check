import { runCollector } from './types'

type UAData = {
  brands?: { brand: string; version: string }[]
  mobile?: boolean
  platform?: string
  getHighEntropyValues?: (hints: string[]) => Promise<Record<string, unknown>>
}

export function collectClientHints() {
  return runCollector('clientHints', 'Client Hints', async () => {
    const uaData = (navigator as Navigator & { userAgentData?: UAData }).userAgentData
    if (!uaData) {
      return {
        supported: false,
        brands: null,
        mobile: null,
        platform: null,
        highEntropy: null,
      }
    }
    let highEntropy: Record<string, unknown> | null = null
    if (uaData.getHighEntropyValues) {
      try {
        highEntropy = await uaData.getHighEntropyValues([
          'architecture',
          'bitness',
          'model',
          'platformVersion',
          'uaFullVersion',
          'fullVersionList',
          'wow64',
        ])
      } catch {
        highEntropy = null
      }
    }
    return {
      supported: true,
      brands: uaData.brands ?? null,
      mobile: uaData.mobile ?? null,
      platform: uaData.platform ?? null,
      highEntropy,
    }
  })
}
