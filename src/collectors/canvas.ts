import { runCollector } from './types'
import { sha256Hex } from '@/lib/hash'

export function collectCanvas() {
  return runCollector('canvas', 'Canvas 2D', async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 300
    canvas.height = 150
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('unsupported: no 2d context')

    ctx.textBaseline = 'top'
    ctx.font = '14px Arial'
    ctx.fillStyle = '#f60'
    ctx.fillRect(0, 0, 300, 30)
    ctx.fillStyle = '#069'
    ctx.fillText('Fingerprint MVP 指纹检测 😃', 2, 2)
    ctx.fillStyle = 'rgba(102, 204, 0, 0.7)'
    ctx.fillText('Fingerprint MVP 指纹检测 😃', 4, 20)

    ctx.beginPath()
    ctx.arc(50, 80, 30, 0, Math.PI * 2)
    ctx.closePath()
    ctx.fillStyle = 'rgb(255,0,255)'
    ctx.fill()

    const gradient = ctx.createLinearGradient(0, 0, 200, 0)
    gradient.addColorStop(0, 'red')
    gradient.addColorStop(0.5, 'green')
    gradient.addColorStop(1, 'blue')
    ctx.fillStyle = gradient
    ctx.fillRect(100, 60, 180, 40)

    const dataUrl = canvas.toDataURL()
    const hash = await sha256Hex(dataUrl)
    ctx.rect(0, 0, 10, 10)
    ctx.rect(2, 2, 6, 6)
    const winding = ctx.isPointInPath(5, 5, 'evenodd') === false
    return {
      hash,
      dataUrlLength: dataUrl.length,
      winding,
    }
  })
}
