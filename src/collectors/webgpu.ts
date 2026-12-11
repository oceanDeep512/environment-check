import { runCollector } from './types'

type GpuAdapterInfo = {
  vendor: string | null
  architecture: string | null
  device: string | null
  description: string | null
}

/** GPUSupportedLimits 属性通常不可枚举，不能依赖 Object.entries */
const LIMIT_KEYS = [
  'maxTextureDimension2D',
  'maxBindGroups',
  'maxBufferSize',
  'maxComputeWorkgroupSizeX',
] as const

function readLimit(limits: GPUSupportedLimits, key: (typeof LIMIT_KEYS)[number]): number | null {
  try {
    const v = limits[key]
    return typeof v === 'number' && Number.isFinite(v) ? v : null
  } catch {
    return null
  }
}

export function collectWebgpu() {
  return runCollector(
    'webgpu',
    'WebGPU',
    async () => {
      const gpu = navigator.gpu
      if (!gpu) throw new Error('unsupported: navigator.gpu 不可用')

      const adapter = await gpu.requestAdapter()
      if (!adapter) throw new Error('unsupported: 无可用 GPU Adapter')

      let info: GpuAdapterInfo = {
        vendor: null,
        architecture: null,
        device: null,
        description: null,
      }

      try {
        // Chromium: adapter.info；部分实现仍提供 requestAdapterInfo()
        const maybeInfo = (adapter as GPUAdapter & { info?: GpuAdapterInfo }).info
        if (maybeInfo) {
          info = {
            vendor: maybeInfo.vendor ?? null,
            architecture: maybeInfo.architecture ?? null,
            device: maybeInfo.device ?? null,
            description: maybeInfo.description ?? null,
          }
        } else {
          const legacy = adapter as GPUAdapter & {
            requestAdapterInfo?: () => Promise<GpuAdapterInfo>
          }
          if (typeof legacy.requestAdapterInfo === 'function') {
            const got = await legacy.requestAdapterInfo()
            info = {
              vendor: got.vendor ?? null,
              architecture: got.architecture ?? null,
              device: got.device ?? null,
              description: got.description ?? null,
            }
          }
        }
      } catch {
        // 保留 null，不伪造
      }

      const features = [...adapter.features].sort()
      const limits = {
        maxTextureDimension2D: readLimit(adapter.limits, 'maxTextureDimension2D'),
        maxBindGroups: readLimit(adapter.limits, 'maxBindGroups'),
        maxBufferSize: readLimit(adapter.limits, 'maxBufferSize'),
        maxComputeWorkgroupSizeX: readLimit(adapter.limits, 'maxComputeWorkgroupSizeX'),
      }

      return {
        available: true,
        info,
        featureCount: features.length,
        features: features.slice(0, 40),
        limits,
        isFallbackAdapter: Boolean(
          (adapter as GPUAdapter & { isFallbackAdapter?: boolean }).isFallbackAdapter,
        ),
      }
    },
    8000,
  )
}
