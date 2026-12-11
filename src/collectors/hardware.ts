import { runCollector } from './types'

export function collectHardware() {
  return runCollector('hardware', '硬件', async () => {
    const n = navigator as Navigator & {
      deviceMemory?: number
      connection?: { effectiveType?: string; downlink?: number; rtt?: number; saveData?: boolean }
    }
    let battery: Record<string, unknown> | null = null
    try {
      const getBattery = (navigator as Navigator & { getBattery?: () => Promise<{
        charging: boolean
        level: number
        chargingTime: number
        dischargingTime: number
      }> }).getBattery
      if (getBattery) {
        const b = await getBattery.call(navigator)
        battery = {
          charging: b.charging,
          level: b.level,
          chargingTime: b.chargingTime,
          dischargingTime: b.dischargingTime,
        }
      }
    } catch {
      battery = null
    }

    let mediaDevices: { audioinput: number; videoinput: number; audiooutput: number } | null = null
    try {
      if (navigator.mediaDevices?.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices()
        mediaDevices = {
          audioinput: devices.filter((d) => d.kind === 'audioinput').length,
          videoinput: devices.filter((d) => d.kind === 'videoinput').length,
          audiooutput: devices.filter((d) => d.kind === 'audiooutput').length,
        }
      }
    } catch {
      mediaDevices = null
    }

    return {
      hardwareConcurrency: navigator.hardwareConcurrency,
      deviceMemory: n.deviceMemory ?? null,
      maxTouchPoints: navigator.maxTouchPoints,
      connection: n.connection
        ? {
            effectiveType: n.connection.effectiveType ?? null,
            downlink: n.connection.downlink ?? null,
            rtt: n.connection.rtt ?? null,
            saveData: n.connection.saveData ?? null,
          }
        : null,
      battery,
      mediaDevices,
    }
  })
}
