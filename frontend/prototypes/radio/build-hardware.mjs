import { build } from 'vite'
import tailwind from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

const dir = fileURLToPath(new URL('.', import.meta.url))
await build({
  root: fileURLToPath(new URL('../../', import.meta.url)),
  configFile: false,
  publicDir: false,
  plugins: [tailwind()],
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: dir + 'dist',
    emptyOutDir: true,
    lib: {
      entry: dir + 'mount.tsx',
      name: 'Radio',
      formats: ['iife'],
      fileName: () => 'hardware.js',
      cssFileName: 'hardware',
    },
  },
})
