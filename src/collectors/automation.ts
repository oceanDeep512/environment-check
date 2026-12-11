import { runCollector } from './types'

export function collectAutomation() {
  return runCollector('automation', '自动化检测', () => {
    const w = window as Window & {
      callPhantom?: unknown
      _phantom?: unknown
      __nightmare?: unknown
      domAutomation?: unknown
      domAutomationController?: unknown
    }

    const seals: string[] = []
    try {
      if (navigator.webdriver) seals.push('navigator.webdriver=true')
    } catch {
      seals.push('navigator.webdriver threw')
    }
    if (w.callPhantom || w._phantom) seals.push('phantom')
    if (w.__nightmare) seals.push('nightmare')
    if (w.domAutomation || w.domAutomationController) seals.push('domAutomation')

    let toStringTampered = false
    try {
      toStringTampered = !Function.prototype.toString
        .call(Function.prototype.toString)
        .includes('[native code]')
    } catch {
      toStringTampered = true
    }

    let notificationPermission: string = 'unknown'
    try {
      notificationPermission = Notification.permission
    } catch {
      notificationPermission = 'error'
    }

    return {
      webdriver: navigator.webdriver,
      headlessUa: /HeadlessChrome/.test(navigator.userAgent),
      phantom: !!(w.callPhantom || w._phantom),
      nightmare: !!w.__nightmare,
      seleniumHints: seals,
      notificationPermission,
      pluginsLength: navigator.plugins.length,
      languagesLength: navigator.languages?.length ?? 0,
      functionToStringTampered: toStringTampered,
      outerInnerDelta: {
        width: window.outerWidth - window.innerWidth,
        height: window.outerHeight - window.innerHeight,
      },
    }
  })
}
