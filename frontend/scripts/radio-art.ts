import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import sharp from 'sharp'
import type { Plugin } from 'vite'

export const radioCrops = {
  editions: { left: 0, top: 0, width: 1860, height: 424 },
  groove: { left: 96, top: 64, width: 448, height: 416 },
}

export async function trimSheet(name: keyof typeof radioCrops, source: string, folder: string) {
  const path = resolve(folder, name + '.png')
  await mkdir(folder, { recursive: true })
  await sharp(source).extract(radioCrops[name]).png({ adaptiveFiltering: true }).toFile(path)
  return path
}

export function radioArt(): Plugin {
  const sheets = new Map<string, Promise<string>>()
  return {
    name: 'radio-art',
    apply: 'build',
    enforce: 'pre',
    config() {
      return { define: { 'import.meta.env.SHIBA_RADIO_CROPS': JSON.stringify(radioCrops) } }
    },
    resolveId(source, importer) {
      if (!importer || !importer.endsWith('/src/application/radio/screen.tsx')) return
      const name = source === './editions.png' ? 'editions' : source === './groove.png' ? 'groove' : null
      if (!name) return
      const existing = sheets.get(name)
      if (existing) return existing
      const path = resolve(dirname(importer), source)
      this.addWatchFile(path)
      const trimmed = trimSheet(name, path, resolve('node_modules/.cache/shiba-radio'))
      sheets.set(name, trimmed)
      return trimmed
    },
  }
}
