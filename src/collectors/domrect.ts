import { runCollector } from './types'
import { sha256Hex } from '@/lib/hash'

function measureRect(el: HTMLElement) {
  const rect = el.getBoundingClientRect()
  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    top: rect.top,
    left: rect.left,
    right: rect.right,
    bottom: rect.bottom,
  }
}

export function collectDomrect() {
  return runCollector('domrect', 'DOMRect', async () => {
    const host = document.createElement('div')
    host.style.cssText =
      'position:absolute;left:-9999px;top:0;width:123.456789px;height:67.891011px;font-size:12.3456px;line-height:1.23456;padding:1.1111px;border:0.3333px solid transparent;transform:matrix(1.0001,0.0002,-0.0003,1.0004,0.5,0.25);'
    host.textContent = 'DOMRect probe 指纹 æøå 中文'
    document.body.appendChild(host)

    try {
      const rect = measureRect(host)
      const range = document.createRange()
      range.selectNodeContents(host)
      const rangeRect = range.getBoundingClientRect()

      const payload = {
        element: rect,
        range: {
          width: rangeRect.width,
          height: rangeRect.height,
          x: rangeRect.x,
          y: rangeRect.y,
        },
        devicePixelRatio: window.devicePixelRatio,
      }
      const hash = await sha256Hex(JSON.stringify(payload))
      return {
        hash,
        element: rect,
        range: payload.range,
        devicePixelRatio: window.devicePixelRatio,
        note: '浮点舍入差异可用于区分渲染引擎 / DPI，非唯一指纹',
      }
    } finally {
      host.remove()
    }
  })
}
