import type { CollectorResult } from './types'
import { collectNavigator } from './navigator'
import { collectClientHints } from './clientHints'
import { collectPlugins } from './plugins'
import { collectScreen } from './screen'
import { collectTimezone } from './timezone'
import { collectLanguage } from './language'
import { collectHardware } from './hardware'
import { collectCanvas } from './canvas'
import { collectWebgl } from './webgl'
import { collectAudio } from './audio'
import { collectFonts } from './fonts'
import { collectStorage } from './storage'
import { collectPrivacy } from './privacy'
import { collectAutomation } from './automation'
import { collectWebRTC } from './webrtc'
import { collectWebgpu } from './webgpu'
import { collectDomrect } from './domrect'
import { collectSpeech } from './speech'
import { collectMedia } from './media'
import { collectPermissions } from './permissions'
import { collectIncognito } from './incognito'
import { collectAdblock } from './adblock'
import { collectIntegrity } from './integrity'
import { sha256Hex, stableStringify } from '@/lib/hash'

const COLLECTORS = [
  collectNavigator,
  collectClientHints,
  collectPlugins,
  collectScreen,
  collectTimezone,
  collectLanguage,
  collectHardware,
  collectCanvas,
  collectWebgl,
  collectAudio,
  collectFonts,
  collectStorage,
  collectPrivacy,
  collectAutomation,
  collectWebRTC,
  collectWebgpu,
  collectDomrect,
  collectSpeech,
  collectMedia,
  collectPermissions,
  collectIncognito,
  collectAdblock,
  collectIntegrity,
] as const

export async function runAllCollectors(): Promise<CollectorResult[]> {
  return Promise.all(COLLECTORS.map((fn) => fn()))
}

/** Build visitorId from stable subset of signals (not including volatile ones). */
export async function computeVisitorId(results: CollectorResult[]): Promise<string> {
  const byKey = Object.fromEntries(results.map((r) => [r.key, r]))
  const payload = {
    ua: (byKey.navigator?.value as { userAgent?: string } | null)?.userAgent ?? null,
    platform: (byKey.navigator?.value as { platform?: string } | null)?.platform ?? null,
    languages: (byKey.navigator?.value as { languages?: string[] } | null)?.languages ?? null,
    screen: byKey.screen?.value ?? null,
    timezone: byKey.timezone?.value ?? null,
    canvas: (byKey.canvas?.value as { hash?: string } | null)?.hash ?? null,
    webgl: (byKey.webgl?.value as { hash?: string } | null)?.hash ?? null,
    audio: (byKey.audio?.value as { hash?: string } | null)?.hash ?? null,
    fonts: (byKey.fonts?.value as { detected?: string[] } | null)?.detected ?? null,
    domrect: (byKey.domrect?.value as { hash?: string } | null)?.hash ?? null,
    media: (byKey.media?.value as { hash?: string } | null)?.hash ?? null,
    speech: (byKey.speech?.value as { hash?: string } | null)?.hash ?? null,
    hardware: {
      cores: (byKey.hardware?.value as { hardwareConcurrency?: number } | null)?.hardwareConcurrency,
      memory: (byKey.hardware?.value as { deviceMemory?: number } | null)?.deviceMemory,
      touch: (byKey.hardware?.value as { maxTouchPoints?: number } | null)?.maxTouchPoints,
    },
  }
  return sha256Hex(stableStringify(payload))
}

export type { CollectorResult }
