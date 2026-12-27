import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { styleSources, routeStyles } from './scripts/route-styles'
import { radioArt } from './scripts/radio-art'
import { pcmPlugin } from './scripts/pcm'
import { nitro } from 'nitro/vite'
import { cp } from 'node:fs/promises'
import { resolve } from 'node:path'

export default defineConfig(({ command, mode }) => {
  const building = command === 'build'
  return {
    build: {
      copyPublicDir: !building,
      assetsInlineLimit(file) {
        if (file.endsWith('.woff2')) return false
      },
    },
    plugins: [
      {
        name: 'exclude-story-assets',
        apply: 'build',
        async writeBundle({ dir }) {
          if (this.environment.name !== 'client' || !dir) return
          const publicAssets = this.environment.config.publicDir
          const prototypes = resolve(publicAssets, 'assets/prototypes')
          await cp(publicAssets, dir, { recursive: true, filter: path => path !== prototypes })
        },
      },
      pcmPlugin,
      radioArt(),
      styleSources,
      tailwindcss(),
      routeStyles,
      tanstackStart(),
      building && mode === 'civo' && nitro({ compressPublicAssets: { gzip: true, brotli: true } }),
      react(),
    ],
  }
})
