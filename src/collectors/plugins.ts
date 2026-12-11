import { runCollector } from './types'

export function collectPlugins() {
  return runCollector('plugins', '插件 / MIME', () => {
    const plugins = [...navigator.plugins].map((p) => ({
      name: p.name,
      filename: p.filename,
      description: p.description,
    }))
    const mimeTypes = [...navigator.mimeTypes].map((m) => ({
      type: m.type,
      description: m.description,
      suffixes: m.suffixes,
    }))
    return { plugins, mimeTypes, pluginCount: plugins.length }
  })
}
