import { mutedPage } from '../../scripts/muted-page.mjs'
import { pcmPlugin } from '../../scripts/pcm.ts'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'

export async function testPage(t, options, engine = chromium) {
  const browser = await engine.launch()
  t.after(() => browser.close())
  return mutedPage(browser, options)
}

export async function serveFixture(t, name, source, mount, extraEntries = []) {
  const entry = '/' + name + '.js'
  const server = await createServer({
    configFile: false, publicDir: false, cacheDir: 'node_modules/.vite-' + name + '-test',
    optimizeDeps: {
      entries: ['src/application/lounge/aqua/live-screening.tsx', ...extraEntries],
      include: ['react-dom/client'],
    },
    plugins: [pcmPlugin, tailwind(), react(), {
      name,
      resolveId(id) { if (id === entry) return id },
      load(id) { if (id === entry) return source },
    }],
    server: { host: '127.0.0.1', port: 0, hmr: false },
  })
  t.after(() => server.close())
  await server.listen()
  const viewport = '<meta name="viewport" content="width=device-width,initial-scale=1">'
  const body = '<!doctype html>' + (mount ? viewport + mount : '<body>') + '<script type="module" src="' + entry + '"></script>'
  return async (context, engine, options, timeout) => {
    const page = await testPage(context, options, engine)
    if (timeout) page.setDefaultTimeout(timeout)
    page.on('pageerror', error => assert.fail(error.message))
    await page.route('**/' + name + '.html*', route => route.fulfill({ contentType: 'text/html', body }))
    await page.goto(server.resolvedUrls.local[0] + name + '.html')
    return page
  }
}
