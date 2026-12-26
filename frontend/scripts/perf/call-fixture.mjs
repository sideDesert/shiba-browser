import { mkdir, readdir, writeFile } from 'node:fs/promises'
import { basename, join, resolve, sep } from 'node:path'
import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { build, normalizePath } from 'vite'
import { pcmPlugin } from '../pcm.ts'
import { fixture } from '../../test/browser/call-navigation.mjs'

if (!process.argv[2]) throw Error('Usage: node scripts/perf/call-fixture.mjs <empty-output-directory>')
const outDir = resolve(process.argv[2])
const root = basename(process.cwd()) === 'frontend' ? resolve('..') : process.cwd()
if (outDir === root || outDir.startsWith(root + sep)) throw Error('Use an output directory outside the project')
await mkdir(outDir, { recursive: true })
if ((await readdir(outDir)).length) throw Error('Use a fresh output directory for each call fixture build')

const entry = normalizePath(resolve('call-navigation.js'))
process.env.NODE_ENV = 'production'
const result = await build({
  configFile: false, envFile: false, mode: 'production', publicDir: false, cacheDir: join(outDir, '.vite'),
  plugins: [
    {
      name: 'call-navigation-fixture',
      enforce: 'pre',
      resolveId(id) { if (id === entry) return entry },
      load(id) { if (id === entry) return fixture },
      transform(source, id) {
        if (id.endsWith('/src/styles.css')) {
          return source.replace('@import "tailwindcss";', '@import "tailwindcss" source("./");')
        }
      },
    },
    pcmPlugin, tailwind(), react(),
  ],
  build: {
    outDir, emptyOutDir: false, cssCodeSplit: false,
    rolldownOptions: { input: entry },
  },
})
const files = [result].flat().flatMap(bundle => bundle.output)
const script = files.find(file => file.type === 'chunk' && file.isEntry)
const css = files.find(file => file.type === 'asset' && file.fileName.endsWith('.css'))
if (!script || !css) throw Error('Missing call fixture entry or stylesheet')
await writeFile(join(outDir, 'index.html'), `<!doctype html>
<meta charset="utf-8">
<meta name="shiba-fixture" content="call-production">
<meta name="shiba-entry" content="/${script.fileName}">
<link rel="stylesheet" href="/${css.fileName}">
<body><script type="module" src="/${script.fileName}"></script>
`)
