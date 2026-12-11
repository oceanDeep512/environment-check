import { runCollector } from './types'
import { sha256Hex } from '@/lib/hash'

function getWebglInfo(canvas: HTMLCanvasElement, contextId: 'webgl' | 'webgl2') {
  const gl = canvas.getContext(contextId, { preserveDrawingBuffer: true }) as
    | WebGLRenderingContext
    | WebGL2RenderingContext
    | null
  if (!gl) return null

  const dbgInfo = gl.getExtension('WEBGL_debug_renderer_info') as WEBGL_debug_renderer_info | null
  const vendor = dbgInfo
    ? gl.getParameter(dbgInfo.UNMASKED_VENDOR_WEBGL)
    : gl.getParameter(gl.VENDOR)
  const renderer = dbgInfo
    ? gl.getParameter(dbgInfo.UNMASKED_RENDERER_WEBGL)
    : gl.getParameter(gl.RENDERER)

  const extensions = gl.getSupportedExtensions() || []
  const params: Record<string, unknown> = {
    vendor: gl.getParameter(gl.VENDOR),
    renderer: gl.getParameter(gl.RENDERER),
    version: gl.getParameter(gl.VERSION),
    shadingLanguageVersion: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
    unmaskedVendor: vendor,
    unmaskedRenderer: renderer,
    maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    maxRenderbufferSize: gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
    maxViewportDims: gl.getParameter(gl.MAX_VIEWPORT_DIMS),
    maxVertexAttribs: gl.getParameter(gl.MAX_VERTEX_ATTRIBS),
    aliasedLineWidthRange: Array.from(gl.getParameter(gl.ALIASED_LINE_WIDTH_RANGE) as Float32Array),
    aliasedPointSizeRange: Array.from(gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array),
  }

  const vsSource = 'attribute vec2 a; void main(){ gl_Position = vec4(a,0.0,1.0); }'
  const fsSource =
    'precision mediump float; void main(){ gl_FragColor = vec4(0.2,0.6,0.9,1.0); }'
  const vs = gl.createShader(gl.VERTEX_SHADER)!
  gl.shaderSource(vs, vsSource)
  gl.compileShader(vs)
  const fs = gl.createShader(gl.FRAGMENT_SHADER)!
  gl.shaderSource(fs, fsSource)
  gl.compileShader(fs)
  const prog = gl.createProgram()!
  gl.attachShader(prog, vs)
  gl.attachShader(prog, fs)
  gl.linkProgram(prog)
  gl.useProgram(prog)
  const buf = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.0, 0.5]), gl.STATIC_DRAW)
  const loc = gl.getAttribLocation(prog, 'a')
  gl.enableVertexAttribArray(loc)
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
  gl.clearColor(0.1, 0.1, 0.1, 1)
  gl.clear(gl.COLOR_BUFFER_BIT)
  gl.drawArrays(gl.TRIANGLES, 0, 3)

  let pixels: string | null = null
  try {
    pixels = canvas.toDataURL()
  } catch {
    pixels = null
  }

  return {
    contextId,
    params,
    extensions,
    extensionCount: extensions.length,
    pixels,
  }
}

export function collectWebgl() {
  return runCollector('webgl', 'WebGL', async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 128
    const webgl = getWebglInfo(canvas, 'webgl')
    const canvas2 = document.createElement('canvas')
    canvas2.width = 256
    canvas2.height = 128
    const webgl2 = getWebglInfo(canvas2, 'webgl2')

    if (!webgl && !webgl2) throw new Error('unsupported: no webgl')

    const hashInput = JSON.stringify({
      v1: webgl?.params,
      v2: webgl2?.params,
      ext1: webgl?.extensions,
      ext2: webgl2?.extensions,
      px: webgl?.pixels || webgl2?.pixels,
    })
    const hash = await sha256Hex(hashInput)

    return {
      hash,
      webgl: webgl
        ? {
            unmaskedVendor: webgl.params.unmaskedVendor,
            unmaskedRenderer: webgl.params.unmaskedRenderer,
            version: webgl.params.version,
            extensionCount: webgl.extensionCount,
            maxTextureSize: webgl.params.maxTextureSize,
          }
        : null,
      webgl2: webgl2
        ? {
            unmaskedVendor: webgl2.params.unmaskedVendor,
            unmaskedRenderer: webgl2.params.unmaskedRenderer,
            version: webgl2.params.version,
            extensionCount: webgl2.extensionCount,
          }
        : null,
    }
  })
}
