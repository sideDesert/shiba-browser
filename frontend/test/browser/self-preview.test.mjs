import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import test from 'node:test'
import { chromium, devices, webkit } from 'playwright-core'
import { createServer } from 'vite'
import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'

const fixture = `
  import '/src/styles.css'
  import '/src/features/desktop/mobile-workspace.css'
  import { createElement as h } from 'react'
  import { createRoot } from 'react-dom/client'
  import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
  import { LiveBrowserPane } from '/src/features/rooms/media/browser-pane.tsx'
  import { BrowserCall } from '/src/features/rooms/media/browser-call.ts'

  const track = id => ({
    attach(video) { video.poster = '/assets/prototypes/room-layouts/' + id + '.webp' },
    detach(video) { video.removeAttribute('poster') },
  })
  BrowserCall.prototype.watch = function () {
    const local = track('you')
    const guest = { id: 'maya', name: 'Maya', video: track('maya') }
    const sync = (camera, microphone) => {
      const cameras = [{ id: 'local', name: 'You', video: camera ? local : undefined }]
      if (location.search) cameras.push(guest)
      this.update({ phase: 'connected', camera, microphone, cameras })
    }
    this.toggleDevice = device => {
      const { camera, microphone } = this.getSnapshot()
      sync(device === 'camera' ? !camera : camera, device === 'microphone' ? !microphone : microphone)
    }
    sync(true, true)
  }
  createRoot(document.querySelector('main')).render(h(QueryClientProvider, { client: new QueryClient() },
    h(LiveBrowserPane, { roomId: 'test', canStartCall: true, canStartBrowser: false })))
`

test('live camera preview keeps local controls accessible', async t => {
  const server = await createServer({
    configFile: false, cacheDir: 'node_modules/.vite-self-preview-test', plugins: [tailwind(), react(), {
      name: 'self-preview',
      resolveId(id) { if (id === '/self-preview.js') return id },
      load(id) { if (id === '/self-preview.js') return fixture },
    }],
    optimizeDeps: { entries: ['src/features/rooms/media/browser-pane.tsx'], include: ['react-dom/client'] },
    server: { host: '127.0.0.1', port: 5199, hmr: false },
  })
  t.after(() => server.close())
  await server.listen()
  const output = '../tmp/self13/after'
  await mkdir(output, { recursive: true })
  for (const engine of [webkit, chromium]) {
    const browser = await engine.launch()
    t.after(() => browser.close())
    const mobile = engine === webkit
    for (const width of mobile ? [320, 402, 568, 852] : [1200]) for (const colorScheme of ['light', 'dark']) {
      await t.test(width + '-' + colorScheme, async t => {
        const landscape = mobile && width >= 568
        const page = await browser.newPage({
          ...(mobile && devices['iPhone 15']), viewport: { width, height: width === 568 ? 320 : landscape ? 393 : 720 }, colorScheme,
        })
        t.after(() => page.close())
        page.setDefaultTimeout(5000)
        const errors = []
        page.on('pageerror', error => errors.push(error.message))
        await page.route('**/self-preview.html*', route => route.fulfill({
          contentType: 'text/html', body: `
            <meta name="viewport" content="width=device-width,initial-scale=1">
            <div class="shiba-desktop" ${mobile ? 'data-mobile' : ''} style="height:100dvh">
              <main class="live-screening"></main>
            </div>
            <script type="module" src="/self-preview.js"></script>`,
        }))
        const local = page.getByRole('article', { name: 'You', exact: true })
        const camera = local.locator('video')
        const open = async query => {
          await page.goto(server.resolvedUrls.local[0] + 'self-preview.html' + query)
          await camera.waitFor()
          await page.waitForLoadState('networkidle')
          if (!mobile) await local.hover()
        }
        const shot = state => page.screenshot({ path: output + '/' + t.name + '-' + state + '.png', scale: 'css' })
        const tap = async (name, tile = local) => {
          const button = tile.getByRole('button', { name, exact: true })
          await button.scrollIntoViewIfNeeded()
          if (mobile) {
            const rect = await button.boundingBox()
            assert.ok(rect.width >= 44 && rect.height >= 44)
            await button.tap()
          }
          else await button.click()
        }
        const checkLayout = async (tile = local) => {
          const { controls, media, fit } = await tile.evaluate(tile => {
            const rect = el => el.getBoundingClientRect().toJSON()
            const preview = tile.querySelector('video, .participant-initials')
            return {
              controls: [...tile.querySelectorAll('button')].map(rect),
              media: rect(preview),
              fit: getComputedStyle(preview).objectFit,
            }
          })
          assert.equal(controls.length, tile === local ? 4 : 2)
          assert.ok(media.width > 0 && media.height > 0)
          const on = await tile.locator('video').count()
          if (on) assert.equal(fit, mobile ? 'contain' : 'cover')
          if (!mobile) {
            if (on) assert.ok(controls.every(b => b.left >= media.left && b.right <= media.right && b.top < media.bottom))
            return
          }
          for (const [i, button] of controls.entries()) {
            assert.ok(button.width >= 44 && button.height >= 44)
            assert.ok(button.left >= 0 && button.right <= width)
            if (tile !== local || landscape) assert.ok(button.top >= media.bottom)
            else assert.ok(button.left >= media.right)
            for (const other of controls.slice(i + 1)) {
              assert.ok(button.right <= other.left || other.right <= button.left ||
                button.bottom <= other.top || other.bottom <= button.top)
            }
          }
        }
        await open('')
        await shot('solo')
        await checkLayout()
        await open('?guest')
        if (landscape) {
          const divider = page.getByRole('separator', { name: 'Resize participant videos' })
          const handle = await divider.boundingBox()
          await page.mouse.move(handle.x + handle.width / 2, handle.y + 10)
          await page.mouse.down()
          await page.mouse.move(handle.x + handle.width / 2 + 50, handle.y + 10, { steps: 6 })
          await page.mouse.up()
          const roster = await page.locator('.screening-roster').boundingBox()
          assert.ok(roster.width >= 149 && roster.width <= 151, 'narrow sidebar width ' + roster.width)
        }
        await shot('guest')
        await checkLayout()
        const guest = page.getByRole('article', { name: 'Maya', exact: true })
        const remote = guest.locator('video')
        await remote.waitFor()
        assert.equal(await guest.getByRole('button').count(), 2)
        await checkLayout(guest)
        await tap('Enlarge Maya video', guest)
        await checkLayout(guest)
        await tap('Reduce Maya video', guest)
        await tap('Minimize Maya video', guest)
        await remote.waitFor({ state: 'detached' })
        await tap('Restore Maya video', guest)
        await remote.waitFor()
        await tap('Mute mic')
        await tap('Unmute mic')
        await tap('Turn camera off')
        await camera.waitFor({ state: 'detached' })
        await shot('off')
        await checkLayout()
        await tap('Turn camera on')
        await camera.waitFor()
        const initial = await camera.boundingBox()
        await tap('Enlarge You video')
        await shot('enlarged')
        await checkLayout()
        assert.ok((await camera.boundingBox()).height > initial.height)
        await tap('Reduce You video')
        assert.equal((await camera.boundingBox()).height, initial.height)
        await tap('Minimize You video')
        await camera.waitFor({ state: 'detached' })
        await shot('minimized')
        assert.ok(await local.locator('.participant-name').evaluate(el => el.scrollWidth <= el.clientWidth))
        assert.ok(await remote.isVisible())
        await tap('Restore You video')
        await camera.waitFor()
        await checkLayout()
        await shot('restored')
        assert.equal(await remote.getAttribute('poster'), '/assets/prototypes/room-layouts/maya.webp')
        assert.deepEqual(errors, [])
      })
    }
  }
})
