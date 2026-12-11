import { runCollector } from './types'
import { sha256Hex } from '@/lib/hash'

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (typeof speechSynthesis === 'undefined') {
    return Promise.reject(new Error('unsupported: speechSynthesis'))
  }

  const existing = speechSynthesis.getVoices()
  if (existing.length > 0) return Promise.resolve(existing)

  return new Promise((resolve, reject) => {
    const onChange = () => {
      clearTimeout(timer)
      speechSynthesis.removeEventListener('voiceschanged', onChange)
      resolve(speechSynthesis.getVoices())
    }
    const timer = setTimeout(() => {
      speechSynthesis.removeEventListener('voiceschanged', onChange)
      const late = speechSynthesis.getVoices()
      if (late.length > 0) resolve(late)
      else reject(new Error('unsupported: 语音列表为空或加载超时'))
    }, 1500)

    speechSynthesis.addEventListener('voiceschanged', onChange)
  })
}

export function collectSpeech() {
  return runCollector(
    'speech',
    '语音合成',
    async () => {
      const voices = await loadVoices()
      const list = voices.map((v) => ({
        name: v.name,
        lang: v.lang,
        localService: v.localService,
        default: v.default,
        voiceURI: v.voiceURI,
      }))
      const hash = await sha256Hex(
        JSON.stringify(list.map((v) => `${v.name}|${v.lang}|${v.localService}`).sort()),
      )
      return {
        count: list.length,
        hash,
        defaultVoice: list.find((v) => v.default) ?? list[0] ?? null,
        voices: list.slice(0, 60),
        truncated: list.length > 60,
      }
    },
    4000,
  )
}
