import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  root: fileURLToPath(new URL('../../', import.meta.url)),
  appType: 'mpa',
  cacheDir: 'node_modules/.vite-group-settings',
  plugins: [tailwindcss(), react()],
  server: { host: '127.0.0.1', port: 5191, strictPort: true },
})
