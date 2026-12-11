import { runCollector } from './types'

const BASE_FONTS = ['monospace', 'sans-serif', 'serif'] as const
const TEST_FONTS = [
  'Arial',
  'Arial Black',
  'Calibri',
  'Cambria',
  'Comic Sans MS',
  'Consolas',
  'Courier',
  'Courier New',
  'Georgia',
  'Helvetica',
  'Impact',
  'Lucida Console',
  'Lucida Sans Unicode',
  'Menlo',
  'Monaco',
  'Palatino Linotype',
  'Tahoma',
  'Times',
  'Times New Roman',
  'Trebuchet MS',
  'Verdana',
  'PingFang SC',
  'Microsoft YaHei',
  'SimSun',
  'SimHei',
  'Noto Sans CJK SC',
  'Source Han Sans SC',
  'WenQuanYi Micro Hei',
]

function measure(font: string, base: string) {
  const span = document.createElement('span')
  span.style.position = 'absolute'
  span.style.left = '-9999px'
  span.style.fontSize = '72px'
  span.style.fontFamily = "'" + font + "', " + base
  span.textContent = 'mmmmmmmmmmlli'
  document.body.appendChild(span)
  const width = span.offsetWidth
  const height = span.offsetHeight
  document.body.removeChild(span)
  return { width, height }
}

export function collectFonts() {
  return runCollector('fonts', '字体检测', () => {
    const baselines: Record<string, { width: number; height: number }> = {}
    for (const base of BASE_FONTS) {
      const span = document.createElement('span')
      span.style.position = 'absolute'
      span.style.left = '-9999px'
      span.style.fontSize = '72px'
      span.style.fontFamily = base
      span.textContent = 'mmmmmmmmmmlli'
      document.body.appendChild(span)
      baselines[base] = { width: span.offsetWidth, height: span.offsetHeight }
      document.body.removeChild(span)
    }

    const detected: string[] = []
    for (const font of TEST_FONTS) {
      const matched = BASE_FONTS.some((base) => {
        const m = measure(font, base)
        const b = baselines[base]
        if (!b) return false
        return m.width !== b.width || m.height !== b.height
      })
      if (matched) detected.push(font)
    }

    return {
      detected,
      count: detected.length,
      tested: TEST_FONTS.length,
    }
  })
}
