import { runCollector } from './types'

export function collectNavigator() {
  return runCollector('navigator', 'Navigator / UA', () => {
    const n = navigator
    return {
      userAgent: n.userAgent,
      appName: n.appName,
      appVersion: n.appVersion,
      platform: n.platform,
      product: n.product,
      productSub: n.productSub,
      vendor: n.vendor,
      vendorSub: n.vendorSub,
      cookieEnabled: n.cookieEnabled,
      doNotTrack: n.doNotTrack,
      hardwareConcurrency: n.hardwareConcurrency,
      deviceMemory: (n as Navigator & { deviceMemory?: number }).deviceMemory ?? null,
      maxTouchPoints: n.maxTouchPoints,
      pdfViewerEnabled: (n as Navigator & { pdfViewerEnabled?: boolean }).pdfViewerEnabled ?? null,
      webdriver: n.webdriver,
      languages: [...(n.languages || [])],
      language: n.language,
      onLine: n.onLine,
    }
  })
}
