import { runCollector } from './types'

type GpuAdapterInfo = {
  vendor: string | null
  architecture: string | null
  device: string | null
  description: string | null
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
      const limits: Record<string, number> = {}
      for (const [k, v] of Object.entries(adapter.limits)) {
        if (typeof v === 'number') limits[k] = v
      }

      return {
        available: true,
        info,
        featureCount: features.length,
        features: features.slice(0, 40),
        limits: {
          maxTextureDimension2D: limits.maxTextureDimension2D ?? null,
          maxBindGroups: limits.maxBindGroups ?? null,
          maxBufferSize: limits.maxBufferSize ?? null,
          maxComputeWorkgroupSizeX: limits.maxComputeWorkgroupSizeX ?? null,
        },
        isFallbackAdapter: Boolean(
          (adapter as GPUAdapter & { isFallbackAdapter?: boolean }).isFallbackAdapter,
        ),
      }
    },
    8000,
  )
}
