import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { nitro } from 'nitro/vite'
import { cp } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const productionRouteTree = fileURLToPath(new URL('./.tanstack/routeTree.production.gen.ts', import.meta.url))
const developmentRouteTree = fileURLToPath(new URL('./src/routeTree.gen.ts', import.meta.url))

export default defineConfig(({ command, mode }) => {
  const building = command === 'build'
  return {
    resolve: {
      alias: { '#route-tree': building ? productionRouteTree : developmentRouteTree },
    },
    build: { copyPublicDir: !building },
    plugins: [
      {
        name: 'exclude-playground-from-production',
        apply: 'build',
        enforce: 'pre',
        transform(source, id) {
          if (id.split('?')[0].endsWith('/src/styles.css') && source.startsWith('@layer')) {
            return source + '\n@source not "./features/playground";\n@source not "./routes/playground.tsx";\n'
          }
        },
        async writeBundle({ dir }) {
          if (this.environment.name !== 'client' || !dir) return
          const publicAssets = this.environment.config.publicDir
          const prototypes = resolve(publicAssets, 'assets/prototypes')
          await cp(publicAssets, dir, { recursive: true, filter: path => path !== prototypes })
        },
      },
      tailwindcss(),
      tanstackStart({ router: building ? {
        routeFileIgnorePattern: '^playground([.]|$)',
        generatedRouteTree: productionRouteTree,
      } : {} }),
      building && mode === 'civo' && nitro(),
      react(),
    ],
  }
})
