import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium, webkit, devices } from 'playwright-core'
import { createServer } from 'vite'
import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'

test('shared browser forwards mobile gestures', async t => {
  const server = await createServer({
    configFile: false, cacheDir: 'node_modules/.vite-pad-test', plugins: [tailwind(), react(), {
      name: 'pad-test',
      resolveId(id) { if (id === '/pad-test.js') return id },
      load(id) {
        if (id === '/pad-test.js') return `
            import '/src/styles.css'
            import { createElement } from 'react'
            import { createRoot } from 'react-dom/client'
            import { ControlPad } from '/src/features/browser/controlpad.tsx'
            import { BrowserCall } from '/src/features/rooms/media/browser-call.ts'
            window.inputs = []
            window.destinations = []
            const call = new BrowserCall(null, 'room', true, true, () => {})
            call.room = { localParticipant: {
              async publishData(payload, options) {
                inputs.push(JSON.parse(new TextDecoder().decode(payload)))
                destinations.push(options)
              },
            } }
            call.update({ phase: 'connected', browserInputIdentity: 'input-browser-test' })
            window.revoke = () => call.updatePermissions(true, false)
            createRoot(document.querySelector('div')).render(createElement(ControlPad, {
              aspectRatio: 16/9, onInput: call.sendBrowserInput
            }, createElement('video', { playsInline: true, muted: true })))
          `
      },
    }],
    server: { host: '127.0.0.1', port: 5198, hmr: false },
  })
  t.after(() => server.close())
  await server.listen()
  for (const [engine, device] of [[webkit, 'iPhone 13'], [chromium, 'Pixel 5']]) {
    await t.test(device, async t => {
      const browser = await engine.launch()
      t.after(() => browser.close())
      const page = await browser.newPage(devices[device])
      page.setDefaultTimeout(5000)
      page.on('pageerror', error => console.error(error))
      await page.route('**/pad.html', route => route.fulfill({
        contentType: 'text/html', body: `
          <meta name="viewport" content="width=device-width,initial-scale=1">
          <div style="container-type:size;width:320px;height:180px"></div>
          <script type="module" src="/pad-test.js"></script>`,
      }))
      await page.goto(server.resolvedUrls.local[0] + 'pad.html')
      const pad = page.getByRole('group')
      await pad.tap()
      assert.deepEqual(await page.evaluate(() => inputs), [
        { type: 'click_normalized', data: { x: 0.5, y: 0.5, btn: 1 } },
      ])

      assert.deepEqual(await page.evaluate(() => destinations), [
        { reliable: true, destinationIdentities: ['input-browser-test'] },
      ])
      assert.equal(await pad.evaluate(el => getComputedStyle(el).touchAction), 'pinch-zoom')
      await pad.evaluate(element => {
        inputs.length = 0
        const send = (type, clientY) => element.dispatchEvent(new PointerEvent(type, {
          pointerType: 'touch', isPrimary: true, pointerId: 3, clientX: 160, clientY,
        }))
        send('pointerdown', 130)
        send('pointermove', 90)
        send('pointerup', 90)
        send('pointerdown', 90)
        send('pointercancel', 90)
        send('pointerup', 90)
      })
      await page.waitForFunction(() => inputs.length > 0)
      assert.deepEqual(await page.evaluate(() => inputs), [
        { type: 'scroll_normalized', data: { x: 0.5, y: 0.5, dx: 0, dy: 40 } },
      ])

      await pad.click()
      assert.deepEqual(await page.evaluate(() => inputs.slice(1).map(input => input.type)
        .filter(type => type !== 'mouse_move_normalized')), ['mouse_down_normalized', 'mouse_up_normalized'])

      await page.evaluate(() => { revoke(); inputs.length = 0 })
      await pad.tap()
      assert.deepEqual(await page.evaluate(() => inputs), [])
    })
  }
})
