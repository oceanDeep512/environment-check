import { runCollector } from './types'

export type IceCandidateInfo = {
  type: string | null
  protocol: string | null
  address: string | null
  port: number | null
  foundation: string | null
  raw: string
}

function parseCandidate(raw: string): IceCandidateInfo {
  // candidate:foundation component protocol priority ip port typ type ...
  const parts = raw.split(' ')
  const typIdx = parts.indexOf('typ')
  const type = typIdx >= 0 ? (parts[typIdx + 1] ?? null) : null
  const protocol = parts[2] ?? null
  const address = parts[4] ?? null
  const port = parts[5] ? Number(parts[5]) : null
  return {
    type,
    protocol,
    address,
    port: Number.isFinite(port) ? port : null,
    foundation: parts[0]?.replace('candidate:', '') ?? null,
    raw,
  }
}

function isIpLike(addr: string | null) {
  if (!addr) return false
  if (addr.endsWith('.local')) return false
  return /^(?:\d{1,3}\.){3}\d{1,3}$/.test(addr) || addr.includes(':')
}

export function collectWebRTC() {
  return runCollector(
    'webrtc',
    'WebRTC 泄漏',
    async () => {
      if (typeof RTCPeerConnection === 'undefined') {
        throw new Error('unsupported: RTCPeerConnection')
      }

      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: 'stun:stun.cloudflare.com:3478' },
          { urls: 'stun:stun.l.google.com:19302' },
        ],
      })

      const candidates: IceCandidateInfo[] = []
      const seen = new Set<string>()

      pc.createDataChannel('fp')

      const done = new Promise<void>((resolve) => {
        const timer = setTimeout(() => resolve(), 3500)
        pc.onicecandidate = (ev) => {
          if (!ev.candidate) {
            clearTimeout(timer)
            resolve()
            return
          }
          const raw = ev.candidate.candidate
          if (!raw || seen.has(raw)) return
          seen.add(raw)
          candidates.push(parseCandidate(raw))
        }
        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === 'complete') {
            clearTimeout(timer)
            resolve()
          }
        }
      })

      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      await done
      pc.close()

      const host = candidates.filter((c) => c.type === 'host')
      const srflx = candidates.filter((c) => c.type === 'srflx')
      const relay = candidates.filter((c) => c.type === 'relay')
      const publicIps = [...new Set(srflx.map((c) => c.address).filter(isIpLike))] as string[]
      const localHosts = [...new Set(host.map((c) => c.address).filter(Boolean))] as string[]

      return {
        candidateCount: candidates.length,
        candidates,
        host,
        srflx,
        relay,
        publicIps,
        localHosts,
        sdp: offer.sdp ?? null,
        stun: ['stun.cloudflare.com', 'stun.l.google.com'],
      }
    },
    10000,
  )
}
