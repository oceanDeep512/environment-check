import { runCollector } from './types'
import { sha256Hex } from '@/lib/hash'

const VIDEO_TYPES = [
  'video/mp4; codecs="avc1.42E01E"',
  'video/mp4; codecs="avc1.640028"',
  'video/mp4; codecs="hev1.1.6.L93.B0"',
  'video/mp4; codecs="hvc1.1.6.L93.B0"',
  'video/mp4; codecs="av01.0.04M.08"',
  'video/webm; codecs="vp8"',
  'video/webm; codecs="vp9"',
  'video/webm; codecs="av01.0.04M.08"',
  'video/ogg; codecs="theora"',
]

const AUDIO_TYPES = [
  'audio/mpeg',
  'audio/mp4; codecs="mp4a.40.2"',
  'audio/webm; codecs="opus"',
  'audio/ogg; codecs="vorbis"',
  'audio/ogg; codecs="opus"',
  'audio/wav',
  'audio/flac',
  'audio/aac',
]

function canPlay(el: HTMLMediaElement, type: string) {
  try {
    return el.canPlayType(type) || ''
  } catch {
    return 'error'
  }
}

export function collectMedia() {
  return runCollector('media', '媒体编解码', async () => {
    const video = document.createElement('video')
    const audio = document.createElement('audio')

    const videoSupport = Object.fromEntries(VIDEO_TYPES.map((t) => [t, canPlay(video, t)]))
    const audioSupport = Object.fromEntries(AUDIO_TYPES.map((t) => [t, canPlay(audio, t)]))

    let mediaSourceSupport: Record<string, boolean> | null = null
    if (typeof MediaSource !== 'undefined' && typeof MediaSource.isTypeSupported === 'function') {
      mediaSourceSupport = Object.fromEntries(
        [...VIDEO_TYPES, ...AUDIO_TYPES].map((t) => [t, MediaSource.isTypeSupported(t)]),
      )
    }

    let mediaCapabilities: Record<string, string> | null = null
    if (navigator.mediaCapabilities?.decodingInfo) {
      mediaCapabilities = {}
      const samples = [
        {
          key: 'h264-mp4',
          config: {
            type: 'file' as const,
            video: {
              contentType: 'video/mp4; codecs="avc1.42E01E"',
              width: 1920,
              height: 1080,
              bitrate: 2_000_000,
              framerate: 30,
            },
          },
        },
        {
          key: 'vp9-webm',
          config: {
            type: 'file' as const,
            video: {
              contentType: 'video/webm; codecs="vp9"',
              width: 1920,
              height: 1080,
              bitrate: 2_000_000,
              framerate: 30,
            },
          },
        },
        {
          key: 'opus-webm',
          config: {
            type: 'file' as const,
            audio: {
              contentType: 'audio/webm; codecs="opus"',
              channels: 2,
              bitrate: 128000,
              samplerate: 48000,
            },
          },
        },
      ]
      for (const sample of samples) {
        try {
          const info = await navigator.mediaCapabilities.decodingInfo(
            sample.config as MediaDecodingConfiguration,
          )
          mediaCapabilities[sample.key] = `supported=${info.supported};smooth=${info.smooth};powerEfficient=${info.powerEfficient}`
        } catch (e) {
          mediaCapabilities[sample.key] = `error:${e instanceof Error ? e.message : String(e)}`
        }
      }
    }

    const hash = await sha256Hex(
      JSON.stringify({ videoSupport, audioSupport, mediaSourceSupport, mediaCapabilities }),
    )

    return {
      hash,
      videoSupport,
      audioSupport,
      mediaSourceSupport,
      mediaCapabilities,
      mediaSourceAvailable: typeof MediaSource !== 'undefined',
      mediaCapabilitiesAvailable: Boolean(navigator.mediaCapabilities?.decodingInfo),
    }
  })
}
