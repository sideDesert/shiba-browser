import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium, webkit } from 'playwright-core'
import { createServer } from 'vite'
import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'

test('mobile keyboard forwards editing to the shared browser', async t => {
  const server = await createServer({
    configFile: false, cacheDir: "node_modules/.vite-keyboard-test", plugins: [tailwind(), react(), {
      name: 'keyboard-test',
      resolveId(id) { if (id === '/keyboard-test.js') return id },
      load(id) {
        if (id === '/keyboard-test.js') return `
          import { createElement } from 'react'
          import { createRoot } from 'react-dom/client'
          import '/src/styles.css'
          import { MobileKeyboard } from '/src/features/browser/mobile-keyboard.tsx'
          import { phoneLayout } from '/src/features/desktop/phone-layout.ts'
          const layout = matchMedia(phoneLayout)
          const sync = () => document.body.toggleAttribute('data-mobile', layout.matches)
          layout.addEventListener('change', sync)
          sync()
          window.keys = []
          createRoot(document.body).render(createElement(MobileKeyboard, { send: input => window.keys.push(input.data.key) }))
        `
      },
    }], server: { host: '127.0.0.1', port: 5197, hmr: false },
  })
  await server.listen()
  t.after(() => server.close())
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch()
    t.after(() => browser.close())
    const page = await browser.newPage({ hasTouch: true, viewport: { width: 660, height: 800 } })
    page.setDefaultNavigationTimeout(30000)
    await page.route('**/keyboard.html', route => route.fulfill({
      contentType: 'text/html', body: '<body><script type="module" src="/keyboard-test.js"></script></body>',
    }))
    await page.goto(server.resolvedUrls.local[0] + 'keyboard.html')
    await page.getByRole('button', { name: 'Show keyboard' }).tap()
    await page.keyboard.type('a.b')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Enter')
    assert.deepEqual(await page.evaluate(() => window.keys), ['a', '.', 'b', 'Backspace', 'Enter'])
    await page.getByRole('button', { name: 'Hide keyboard' }).tap()
    await page.getByRole('button', { name: 'Show keyboard' }).waitFor()
    await page.setViewportSize({ width: 661, height: 800 })
    await page.locator('button').waitFor({ state: 'hidden' })
  }
})
