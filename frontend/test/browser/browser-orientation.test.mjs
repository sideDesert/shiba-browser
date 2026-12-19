import assert from 'node:assert/strict'
import test from 'node:test'
import { devices, webkit } from 'playwright-core'
import { createServer } from 'vite'
import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'

const fixture = `
  import '/src/styles.css'
  import '/src/features/desktop/mobile-workspace.css'
  import { createElement as h } from 'react'
  import { createRoot } from 'react-dom/client'
  import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
  import { CinemaTitlebar } from '/src/features/rooms/screening-intent.ts'
  import { LiveBrowserPane } from '/src/features/rooms/media/browser-pane.tsx'
  import { BrowserCall } from '/src/features/rooms/media/browser-call.ts'
  import { Button } from '/src/components/ui/button.tsx'

  BrowserCall.prototype.watch = function () {
    const video = {
      attach(el) {
        Object.defineProperties(el, { videoWidth: { value: 1920 }, videoHeight: { value: 1080 } })
      },
      detach() {},
    }
    this.sendBrowserInput = event => window.inputs.push(event)
    this.update({ phase: 'connected', video, browserOnline: true, controlsBrowser: true, browserInputIdentity: 'input-browser-test',
      cameras: [{ id: 'local', name: 'You' }] })
  }
  window.inputs = []
  createRoot(document.querySelector('main')).render(h(QueryClientProvider, { client: new QueryClient() },
    h(CinemaTitlebar.Provider, { value: document.querySelector('header') },
      h(LiveBrowserPane, { roomId: 'test', canStartCall: true, canStartBrowser: true,
        chat: h(Button, { iconOnly: true, 'aria-label': 'Show chat' }) }))))
`

test('shared browser stays unobstructed and maps taps across mobile rotation', async t => {
  const server = await createServer({
    configFile: false, cacheDir: 'node_modules/.vite-orientation-test', plugins: [tailwind(), react(), {
      name: 'orientation',
      resolveId(id) { if (id === '/orientation.js') return id },
      load(id) { if (id === '/orientation.js') return fixture },
    }],
    optimizeDeps: { entries: ['src/features/rooms/media/browser-pane.tsx'], include: ['react-dom/client'] },
    server: { host: '127.0.0.1', port: 5201, hmr: false },
  })
  t.after(() => server.close())
  await server.listen()
  const browser = await webkit.launch()
  t.after(() => browser.close())
  const page = await browser.newPage(devices['iPhone 15'])
  page.setDefaultTimeout(5000)
  await page.route('**/orientation.html', route => route.fulfill({
    contentType: 'text/html', body: `
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <div class="shiba-desktop" data-mobile>
        <header style="display:flex;height:48px"></header>
        <main class="live-screening" style="height:calc(100dvh - 104px)"></main>
      </div>
      <script type="module" src="/orientation.js"></script>`,
  }))
  await page.goto(server.resolvedUrls.local[0] + 'orientation.html')
  const pad = page.locator('.screening-stage [role=group]')
  await pad.waitFor()
  await page.waitForLoadState('networkidle')
  let letterbox = false
  for (const [width, height] of [[393, 852], [852, 393], [320, 568], [568, 320]]) {
    await page.setViewportSize({ width, height })
    const orientation = width > height ? 'horizontal' : 'vertical'
    await page.locator('.screening-layout[data-orientation="' + orientation + '"]').waitFor()
    for (const open of [true, false]) {
      const toggle = page.getByRole('button', { name: 'all videos' })
      if (await toggle.getAttribute('aria-expanded') !== String(open)) await toggle.tap()
      await page.getByRole('button', { name: 'all videos', expanded: open }).waitFor()
      await page.getByRole('button', { name: 'Show keyboard' }).waitFor()
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      if (width === 568 && open) {
        const divider = await page.getByRole('separator', { name: 'Resize participant videos' }).boundingBox()
        await page.mouse.move(divider.x + divider.width / 2, divider.y + 10)
        await page.mouse.down()
        await page.mouse.move(282, divider.y + 10, { steps: 6 })
        await page.mouse.up()
      }
      const actions = page.locator('.screening-actions')
      const controls = await actions.getByRole('button').all()
      assert.equal(controls.length, 5)
      for (const button of controls) {
        const target = await button.boundingBox()
        assert.ok(target.width >= 44 && target.height >= 44)
      }
      const stage = await page.locator('.screening-stage').boundingBox()
      if (width === 568 && open) assert.ok(stage.width >= 270 && stage.width < 310)
      const stop = actions.getByRole('button', { name: 'Stop browser' })
      assert.equal(await stop.locator('svg').count(), stage.width < 310 ? 1 : 0)
      if (stage.width / stage.height <= 2.2 && stage.width >= 242) {
        assert.ok((await actions.boundingBox()).height <= 50)
      }
      const box = await pad.boundingBox()
      assert.ok(box.width > 0 && Math.abs(box.width - box.height * 16 / 9) < 1)
      for (const selector of ['.screening-actions', '.mobile-call-status']) {
        const area = await page.locator(selector).boundingBox()
        assert.ok(area.x >= box.x + box.width - 0.1 || area.y >= box.y + box.height - 0.1 ||
          area.x + area.width <= box.x + 0.1 || area.y + area.height <= box.y + 0.1, selector)
      }
      const view = await page.locator('.screening-picture').boundingBox()
      if (box.x - view.x > 6 || box.y - view.y > 6) {
        await page.touchscreen.tap(Math.round(view.x + 3), Math.round(view.y + 3))
        assert.deepEqual(await page.evaluate(() => inputs), [])
        letterbox = true
      }
      await page.touchscreen.tap(Math.round(box.x + box.width * 0.75), Math.round(box.y + box.height * 0.8))
      const events = await page.evaluate(() => inputs.splice(0))
      assert.equal(events.length, 1)
      assert.equal(events[0].type, 'click_normalized')
      assert.ok(Math.abs(events[0].data.x - 0.75) < 0.01 && Math.abs(events[0].data.y - 0.8) < 0.01)
    }
  }
  assert.ok(letterbox)
})
