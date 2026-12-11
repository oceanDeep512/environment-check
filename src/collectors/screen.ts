import { runCollector } from './types'

export function collectScreen() {
  return runCollector('screen', '屏幕与窗口', () => {
    const s = window.screen
    return {
      width: s.width,
      height: s.height,
      availWidth: s.availWidth,
      availHeight: s.availHeight,
      colorDepth: s.colorDepth,
      pixelDepth: s.pixelDepth,
      orientation: s.orientation?.type ?? null,
      devicePixelRatio: window.devicePixelRatio,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      outerWidth: window.outerWidth,
      outerHeight: window.outerHeight,
      screenX: window.screenX,
      screenY: window.screenY,
      prefersColorScheme: matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : matchMedia('(prefers-color-scheme: light)').matches
          ? 'light'
          : 'no-preference',
      prefersReducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      pointerCoarse: matchMedia('(pointer: coarse)').matches,
      hoverHover: matchMedia('(hover: hover)').matches,
      colorGamut: matchMedia('(color-gamut: rec2020)').matches
        ? 'rec2020'
        : matchMedia('(color-gamut: p3)').matches
          ? 'p3'
          : matchMedia('(color-gamut: srgb)').matches
            ? 'srgb'
            : null,
    }
  })
}
