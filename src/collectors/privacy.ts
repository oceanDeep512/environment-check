import { runCollector } from './types'

export function collectPrivacy() {
  return runCollector('privacy', '隐私设置', () => {
    const gpc = (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl
    return {
      doNotTrack: navigator.doNotTrack,
      globalPrivacyControl: gpc ?? null,
      cookieEnabled: navigator.cookieEnabled,
    }
  })
}
