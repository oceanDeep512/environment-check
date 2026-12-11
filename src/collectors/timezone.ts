import { runCollector } from './types'

export function collectTimezone() {
  return runCollector('timezone', '时区', () => {
    const dateOffset = new Date().getTimezoneOffset()
    let intlTimezone: string | null = null
    let intlOffset: string | null = null
    try {
      intlTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone
      intlOffset = new Intl.DateTimeFormat('en-US', {
        timeZoneName: 'shortOffset',
      })
        .formatToParts(new Date())
        .find((p) => p.type === 'timeZoneName')?.value ?? null
    } catch {
      /* ignore */
    }
    return {
      dateTimezoneOffsetMinutes: dateOffset,
      intlTimezone,
      intlOffset,
      locale: Intl.DateTimeFormat().resolvedOptions().locale,
    }
  })
}
