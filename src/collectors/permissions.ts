import { runCollector } from './types'

const PERMISSION_NAMES = [
  'accelerometer',
  'ambient-light-sensor',
  'camera',
  'clipboard-read',
  'clipboard-write',
  'geolocation',
  'gyroscope',
  'magnetometer',
  'microphone',
  'midi',
  'notifications',
  'payment-handler',
  'persistent-storage',
  'push',
  'screen-wake-lock',
  'storage-access',
] as const

export function collectPermissions() {
  return runCollector(
    'permissions',
    '权限状态',
    async () => {
      if (!navigator.permissions?.query) {
        throw new Error('unsupported: navigator.permissions.query')
      }

      const states: Record<string, string> = {}
      for (const name of PERMISSION_NAMES) {
        try {
          const status = await navigator.permissions.query({
            name: name as PermissionName,
          })
          states[name] = status.state
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e)
          // 浏览器不认识该权限名 → 标注不可用，不伪造
          states[name] = msg.toLowerCase().includes('not supported') || msg.toLowerCase().includes('is not a valid')
            ? 'unsupported'
            : `error:${msg.slice(0, 80)}`
        }
      }

      return {
        states,
        notificationPermission:
          typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
        queried: PERMISSION_NAMES.length,
      }
    },
    6000,
  )
}
