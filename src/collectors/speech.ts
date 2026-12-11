import { runCollector } from './types'
import { sha256Hex } from '@/lib/hash'

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (typeof speechSynthesis === 'undefined') {
    return Promise.reject(new Error('unsupported: speechSynthesis'))
  }

  const existing = speechSynthesis.getVoices()
  if (existing.length > 0) return Promise.resolve(existing)

  return new Promise((resolve, reject) => {
    const finishEmpty = () => {
      speechSynthesis.removeEventListener('voiceschanged', onChange)
      reject(new Error('unsupported: 语音列表为空或加载超时'))
    }

    const onChange = () => {
      const voices = speechSynthesis.getVoices()
      // voiceschanged 可能在列表仍为空时触发，不能当作成功
      if (voices.length === 0) return
      clearTimeout(timer)
      speechSynthesis.removeEventListener('voiceschanged', onChange)
      resolve(voices)
    }

    const timer = setTimeout(() => {
      speechSynthesis.removeEventListener('voiceschanged', onChange)
      const late = speechSynthesis.getVoices()
      if (late.length > 0) resolve(late)
      else finishEmpty()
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
      if (voices.length === 0) {
        throw new Error('unsupported: 语音列表为空')
      }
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
