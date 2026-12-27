import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium, webkit } from 'playwright-core'
import { serveFixture } from './fixture.mjs'

const fixture = `
  import '/src/styles.css'
  import { createElement as h } from 'react'
  import { createRoot } from 'react-dom/client'
  import { QueryClientProvider } from '@tanstack/react-query'
  import { createQueryClient } from '/src/lib/query.ts'
  import { Console } from '/src/application/service/service.tsx'
  import { ConnectedLounge } from '/src/features/lounge/live-application.tsx'
  import { useLiveScreening } from '/src/application/lounge/aqua/live-screening.tsx'
  import { connectPreview, selfId } from '/stories/application-data.ts'
  import { BrowserCall } from '/src/features/rooms/media/browser-call.ts'
  import clip from '/src/features/welcome/spring.mp4'
  connectPreview()
  window.media = { audio: 0, active: 0, peak: 0, connects: 0 }
  BrowserCall.prototype.watch = function () {
    this.connect = async () => {
      media.connects++
      this.update({ phase: 'connected', browserOnline: true, video: {
        attach(el) {
          el.src = clip
          el.loop = true
          media.peak = Math.max(media.peak, ++media.active)
        },
        detach(el) { el.pause(); media.active-- },
      }, audio: [{ id:'audio', track: { attach() { media.audio++ }, detach() {}, setVolume() {} } }],
        cameras: [{ id:'local', name:'You' }, { id:'maya', name:'Maya' }] })
    }
    window.finish = () => this.update({phase:'idle', video:undefined, browserOnline:false, audio:[], cameras:[]})
  }
  function Shell(props) {
    return h(Console, { ...props, initiallyPowered:true, initialApp:'Lounge' })
  }
  createRoot(document.querySelector('main')).render(h(QueryClientProvider, { client:createQueryClient() },
    h('div', {'data-lounge-theme':'dark'}, h(ConnectedLounge,{userId:selfId, Shell, useScreening:useLiveScreening}))))
`

test('screening stays connected across chats, minimize, resize and restore', async t => {
  const load = await serveFixture(t, 'floating-screening', fixture, '<main></main>', ['src/features/lounge/live-application.tsx'])
  for (const [engine, touch] of [[chromium, true], [webkit, true], [chromium, false]]) {
    await t.test(engine.name() + (touch ? ' touch' : ' desktop'), async t => {
      const page = await load(t, engine, { viewport: touch ? {width:390,height:844} : {width:1280,height:800},
        hasTouch:touch, isMobile:touch, reducedMotion:'reduce' }, 12000)
      const button = name => page.getByRole('button', { name, exact:true })
      const player = page.getByRole('group', { name:'Floating screening' })
      const dock = page.locator('.desktop-dock button').first()
      await button('Start Screening').click()
      await button('Open Lounge').click()
      await player.waitFor()
      await button('New Chat').click()
      await page.locator('.aq-sheet').getByText('Maya', { exact:true }).click()
      await page.getByRole('textbox', { name:'Message' }).fill('Still here')
      await button('Send').click()
      await page.locator('.aq-bubble').filter({hasText:'Still here'}).waitFor()
      await button('Return to Screening').click()
      await button('Open Lounge').click()
      await button('Return to Screening').waitFor()
      await dock.click()
      await page.locator('.aqua-window').waitFor({ state:'hidden' })
      await player.waitFor()
      const original = await player.boundingBox()
      if (!touch) {
        for (const corner of ['nw','ne','sw','se']) {
          const grip = await player.locator('[data-corner=' + corner + ']').boundingBox()
          const before = await player.boundingBox()
          const x = grip.x + 5, y = grip.y + 5
          await page.mouse.move(x,y)
          await page.mouse.down()
          await page.mouse.move(x + (corner.includes('w') ? -24 : 24), y + (corner.includes('n') ? -15 : 15))
          await page.mouse.up()
          await page.waitForFunction(w => document.querySelector('[aria-label="Floating screening"]').offsetWidth > w + 10, before.width)
        }
      } else if (engine === chromium) {
        const cdp = await page.context().newCDPSession(page)
        const pinch = (type, gap) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: gap ?
          [-1,1].map((sign,id) => ({ id, x: original.x + original.width / 2 + sign * gap, y:original.y + 75 })) : [] })
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
        await pinch('touchStart', 35)
        for (let gap = 36; gap <= 55; gap++) await pinch('touchMove', gap)
        await pinch('touchEnd')
        await page.waitForFunction(w => document.querySelector('[aria-label="Floating screening"]').offsetWidth > w * 1.4, original.width)
        const enlarged = await player.boundingBox()
        await pinch('touchStart', 55)
        await pinch('touchMove', 35)
        await pinch('touchEnd')
        await page.waitForFunction(w => document.querySelector('[aria-label="Floating screening"]').offsetWidth < w * .8, enlarged.width)
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
      }
      const resized = await player.boundingBox()
      assert.ok(resized.x >= -1 && resized.x + resized.width <= page.viewportSize().width + 1)
      await player.getByRole('button').click()
      await button('Open Lounge').waitFor()
      assert.deepEqual(await page.evaluate(() => window.media), { audio:1, active:1, peak:1, connects:1 })
      await button('Open Lounge').click()
      await player.waitFor()
      await page.evaluate(() => window.finish())
      await player.waitFor({ state:'detached' })
    })
  }
})
