import { runCollector } from './types'
import { sha256Hex } from '@/lib/hash'

export function collectAudio() {
  return runCollector(
    'audio',
    '音频指纹',
    async () => {
      const Offline =
        window.OfflineAudioContext ||
        (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
          .webkitOfflineAudioContext
      if (!Offline) throw new Error('unsupported: OfflineAudioContext')

      const ctx = new Offline(1, 44100, 44100)
      const oscillator = ctx.createOscillator()
      oscillator.type = 'triangle'
      oscillator.frequency.value = 10000

      const compressor = ctx.createDynamicsCompressor()
      compressor.threshold.value = -50
      compressor.knee.value = 40
      compressor.ratio.value = 12
      compressor.attack.value = 0
      compressor.release.value = 0.25

      oscillator.connect(compressor)
      compressor.connect(ctx.destination)
      oscillator.start(0)

      const buffer = await ctx.startRendering()
      const data = buffer.getChannelData(0)
      let sum = 0
      for (let i = 4500; i < 5000; i++) sum += Math.abs(data[i] ?? 0)
      const hash = await sha256Hex(String(sum))

      let baseLatency: number | null = null
      try {
        if (window.AudioContext) {
          const live = new AudioContext()
          baseLatency = live.baseLatency ?? null
          await live.close()
        }
      } catch {
        baseLatency = null
      }

      return {
        hash,
        sampleRate: buffer.sampleRate,
        length: buffer.length,
        numberOfChannels: buffer.numberOfChannels,
        sum,
        baseLatency,
      }
    },
    8000,
  )
}
