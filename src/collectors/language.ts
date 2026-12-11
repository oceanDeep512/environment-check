import { runCollector } from './types'

export function collectLanguage() {
  return runCollector('language', '语言', () => {
    const dtf = Intl.DateTimeFormat().resolvedOptions()
    const num = new Intl.NumberFormat().resolvedOptions()
    return {
      navigatorLanguage: navigator.language,
      navigatorLanguages: [...(navigator.languages || [])],
      intlLocale: num.locale,
      intlNumberingSystem: num.numberingSystem,
      intlCalendar: dtf.calendar ?? null,
    }
  })
}
