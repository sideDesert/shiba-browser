import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium, webkit, devices } from 'playwright-core'
import { serveFixture } from './fixture.mjs'
import { callFixture } from './call-navigation.mjs'
import { pinchPanel } from './participant-videos.mjs'
import { fixture } from './screening-fixture.mjs'
import { checkTouchTarget } from './touch-target.mjs'

test('shared browser forwards mobile gestures', async t => {
  const load = await serveFixture(t, 'pad', `
    import '/src/styles.css'
    import { createElement } from 'react'
    import { createRoot } from 'react-dom/client'
    import { ControlPad } from '/src/features/browser/controlpad.tsx'
    import { BrowserCall } from '/src/features/rooms/media/browser-call.ts'
    window.inputs = []
    window.destinations = []
    const call = new BrowserCall(null, 'room', () => {})
    call.room = { localParticipant: {
      async publishData(payload, options) {
        inputs.push(JSON.parse(new TextDecoder().decode(payload)))
        destinations.push(options)
      },
    } }
    call.update({ phase: 'connected', browserInputIdentity: 'input-browser-test' })
    window.revoke = () => call.update({ browserInputIdentity: undefined })
    createRoot(document.querySelector('div')).render(createElement(ControlPad, {
      aspectRatio: 16/9, onInput: call.sendBrowserInput
    }, createElement('video', { playsInline: true, muted: true })))
  `, '<div style="container-type:size;width:320px;height:180px"></div>')
  for (const [engine, device] of [[webkit, 'iPhone 13'], [webkit, 'iPad Pro 11'], [chromium, 'Pixel 5']]) {
    await t.test(device, async t => {
      const page = await load(t, engine, devices[device], 5000)
      const pad = page.getByRole('group')
      await pad.evaluate(async element => {
        element.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse', clientX: 0, clientY: 0 }))
        await new Promise(resolve => requestAnimationFrame(resolve))
      })
      await pad.tap()
      assert.deepEqual(await page.evaluate(() => inputs), [
        { type: 'click_normalized', data: { x: 0.5, y: 0.5, btn: 1 } },
      ])

      assert.deepEqual(await page.evaluate(() => destinations), [
        { reliable: true, destinationIdentities: ['input-browser-test'] },
      ])
      assert.equal(await pad.evaluate(el => getComputedStyle(el).touchAction), 'none')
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

      const video = pad.locator('video')
      const gesture = async (start, end) => {
        await page.evaluate(() => { inputs.length = 0 })
        if (engine === chromium) {
          const session = await page.context().newCDPSession(page)
          const touch = (type, points) => session.send('Input.dispatchTouchEvent', {
            type, touchPoints: points.map(([x, y], id) => ({ x, y, id })),
          })
          await touch('touchStart', start)
          await touch('touchMove', end)
          await touch('touchEnd', [])
          await session.detach()
        } else {
          await pad.evaluate((el, [start, end]) => {
            const send = (type, points) => points.forEach(([clientX, clientY], pointerId) =>
              el.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId, clientX, clientY })))
            send('pointerdown', start)
            send('pointermove', end)
            send('pointerup', end)
          }, [start, end])
        }
        return page.evaluate(() => inputs)
      }
      const center = [[120, 90], [200, 90]]
      const wide = [[80, 90], [240, 90]]
      assert.deepEqual(await gesture([[120, 130], [200, 130]], center), [
        { type: 'scroll_normalized', data: { x: 0.5, y: 0.5, dx: 0, dy: 40 } },
      ])
      assert.equal((await video.boundingBox()).width, 320)
      assert.deepEqual(await gesture(center, wide), [])
      assert.equal((await video.boundingBox()).width, 640)
      assert.deepEqual(await gesture([[100, 90], [180, 90]], center), [
        { type: 'scroll_normalized', data: { x: 0.5, y: 0.5, dx: -10, dy: 0 } },
      ])
      await page.touchscreen.tap(80, 90)
      assert.deepEqual(await page.evaluate(() => inputs.at(-1)), {
        type: 'click_normalized', data: { x: 0.375, y: 0.5, btn: 1 },
      })
      assert.deepEqual(await gesture([[160, 90]], [[200, 90]]), [])
      assert.equal((await video.boundingBox()).x, -120)
      assert.deepEqual(await gesture(wide, center), [])
      assert.equal((await video.boundingBox()).width, 320)

      for (let i = 0; i < 3; i++) assert.deepEqual(await gesture(center, wide), [])
      assert.equal((await video.boundingBox()).width, 2560)
      for (let i = 0; i < 3; i++) assert.deepEqual(await gesture(wide, center), [])
      assert.equal((await video.boundingBox()).width, 320)

      await page.evaluate(() => { revoke(); inputs.length = 0 })
      await pad.tap()
      assert.deepEqual(await page.evaluate(() => inputs), [])
    })
  }
})

test('touching a remote editable field focuses the local keyboard', async t => {
  const load = await serveFixture(t, 'keyboard-tap', `
    import '/src/styles.css'
    import { createElement, createRef } from 'react'
    import { createRoot } from 'react-dom/client'
    import { ControlPad } from '/src/features/browser/controlpad.tsx'
    import { MobileKeyboard } from '/src/features/browser/mobile-keyboard.tsx'
    import { BrowserCall } from '/src/features/rooms/media/browser-call.ts'
    import { aqua } from '/src/application/lounge/aqua/styles.ts'
    const call = new BrowserCall(null, 'room', () => {})
    const inputRef = createRef()
    window.inputs = []
    const send = input => inputs.push(input.type)
    const onTouchTap = point => {
      if (call.isEditableBrowserPoint(point)) inputRef.current.focus({ preventScroll: true })
    }
    call.update({ phase: 'connected', browserInputIdentity: 'input-browser-test' })
    window.setFields = () => call.receiveEditableFields('input-browser-test', new TextEncoder().encode(JSON.stringify({
      width: 320, height: 180, fields: [[100, 60, 220, 120]],
    })))
    const root = createRoot(document.getElementById('mount'))
    root.render([
      createElement('div', { key: 'stage', style: { containerType: 'size', width: 320, height: 180 } },
        createElement(ControlPad, { aspectRatio: 16/9, onInput: send, onTouchTap }, createElement('video'))),
      createElement('div', { key: 'rail', className: aqua.rail }, createElement(MobileKeyboard, { send, inputRef })),
    ])
  `, '<div id="mount"></div>')
  for (const [engine, device] of [[webkit, 'iPhone 13'], [chromium, 'Pixel 5']]) {
    await t.test(device, async t => {
      const page = await load(t, engine, devices[device], 5000)
      const pad = page.locator('div:has(> video)')
      const show = page.getByRole('button', { name: 'Show keyboard' })
      const hide = page.getByRole('button', { name: 'Hide keyboard' })
      await show.waitFor()
      await page.evaluate(() => setFields())
      await pad.tap({ position: { x: 40, y: 30 } })
      assert.equal(await show.isVisible(), true)
      await page.evaluate(() => setFields())
      await pad.tap()
      await hide.waitFor()
      assert.deepEqual(await page.evaluate(() => inputs), ['click_normalized', 'click_normalized'])
      await hide.tap()
    })
  }
})

async function watchStage(page) {
  const stage = page.locator('.aq-browser')
  const lounge = page.locator('.aqua-window')
  await page.waitForFunction(() => {
    const rail = document.querySelector('.aq-rail')
    const view = document.querySelector('.aq-browser').getBoundingClientRect()
    const size = window.sizes.at(-1)
    return size && rail.offsetHeight === parseFloat(getComputedStyle(rail).getPropertyValue('--aq-rail-height')) &&
      Math.abs(size.width * view.height / (size.height * view.width) - 1) < .01
  })
  const initial = await stage.boundingBox()
  const windowBounds = await lounge.boundingBox()
  await page.evaluate(() => { sizes.length = 0 })
  return async action => {
    await page.waitForTimeout(350)
    assert.deepEqual(await stage.boundingBox(), initial, action + ' moved the browser')
    assert.deepEqual(await lounge.boundingBox(), windowBounds, action + ' moved Lounge')
    assert.deepEqual(await page.evaluate(() => sizes), [], action + ' sent a browser resize')
  }
}

test('Lounge stays put during a call and clears the camera while offline', async t => {
  const session = callFixture(`
    import { Console } from '/src/application/service/service.tsx'
    function Shell(props) {
      return h(Console, { ...props, initiallyPowered: true, initialApp: 'Lounge' })
    }
  `, `
    window.dropConnection = () => {
      const pending = () => new Promise(() => {})
      room.disconnect = pending
      liveApi.leaveCall = pending
      window.reconnect = () => room.emit('reconnected')
      room.emit('reconnecting')
    }
  `)
  const load = await serveFixture(t, 'call-layout', session, '<main></main>', [
    'src/features/lounge/live-application.tsx', 'src/application/service/service.tsx',
  ])
  const phone = { viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true }
  const desktop = { viewport: { width: 1440, height: 900 } }
  for (const [engine, options] of [[webkit, phone], [chromium, phone], [chromium, desktop]]) {
    await t.test(engine.name() + ' ' + options.viewport.width, async t => {
      const page = await load(t, engine, { ...options, reducedMotion: engine === webkit ? 'reduce' : 'no-preference' }, 90000)
      page.setDefaultTimeout(12000)
      const button = name => page.getByRole('button', { name, exact: true })
      const dock = page.locator('.camera-dock > .dock-base')
      if (options.isMobile) await button('Rooms').click()
      await page.getByText('Late Show', { exact: true }).first().click()
      await button('Join Call').waitFor()
      await page.getByRole('dialog').waitFor({ state: 'hidden' })
      await page.evaluate(async () => {
        await document.fonts.ready
        const bounds = () => ['.preview-stage', '.aqua-window', '.aq-body', '.desktop-dock'].map(selector => {
          const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect()
          return { selector, x, y, width, height }
        })
        const initial = bounds()
        const sample = () => {
          const current = bounds()
          if (JSON.stringify(initial) !== JSON.stringify(current)) window.shift = { initial, current }
          else requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      })
      await button('Join Call').click()
      await page.waitForFunction(() => window.events.includes('mic:true'))
      const show = button('Show call controls')
      const leave = button('Leave call')
      if (options.isMobile) {
        if (engine === chromium) await page.locator('.camera-dock').evaluate(panel => {
          const entry = panel.getAnimations().find(a => a.animationName === 'aq-camera-in')
          entry.pause()
          entry.currentTime = entry.effect.getComputedTiming().duration / 2
        })
        const collapsed = await dock.boundingBox()
        await show.tap()
        assert.ok((await dock.boundingBox()).height > collapsed.height)
        await checkTouchTarget(leave)
        const message = page.getByRole('textbox', { name: 'Message' })
        await checkTouchTarget(message)
        await message.fill('Still here')
        await checkTouchTarget(button('Send'))
        await button('Send').tap()
        await page.locator('.aq-bubble').filter({ hasText: 'Still here' }).waitFor()
        await button('Hide call controls').tap()
        if (engine === chromium) {
          const tile = dock.locator('li').first()
          const start = await tile.boundingBox()
          const cdp = await page.context().newCDPSession(page)
          await pinchPanel(page, cdp, tile, [20, 25, 30])
          assert.ok((await tile.boundingBox()).width > start.width)
        }
      }
      const handle = await dock.locator('li > span').first().boundingBox()
      const x = handle.x + handle.width / 2, y = handle.y + handle.height / 2
      const before = await dock.boundingBox()
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x - 30, y - 55, { steps: 4 })
      await page.mouse.up()
      const moved = await dock.boundingBox()
      assert.ok(moved.y < before.y)
      await dock.locator('[data-edge=n]').press('Shift+ArrowUp')
      assert.ok((await dock.boundingBox()).height > moved.height)
      if (await show.isVisible()) await show.tap()
      await page.context().setOffline(true)
      await page.evaluate(() => window.dropConnection())
      await dock.getByText('Reconnecting…').waitFor()
      await leave.click()
      await dock.waitFor({ state: 'detached', timeout: 3000 })
      await page.waitForFunction(() => window.callMedia.closed === 1)
      await page.context().setOffline(false)
      await page.evaluate(() => window.reconnect())
      await button('Join Call').waitFor()
      assert.equal(await page.locator('.camera-dock, audio[autoplay]').count(), 0)
      assert.equal(await page.evaluate(() => window.shift), undefined)
    })
  }
})

test('participant video changes never resize the shared browser', async t => {
  const load = await serveFixture(t, 'screening', fixture, '<main></main>', ['src/application/service/service.tsx'])
  const mobile = { viewport: { width: 402, height: 874 }, isMobile: true, hasTouch: true }
  const desktop = { viewport: { width: 1440, height: 900 } }
  for (const [engine, options] of [[webkit, mobile], [chromium, mobile], [chromium, desktop]]) {
    await t.test(engine.name() + ' ' + options.viewport.width, async t => {
      const page = await load(t, engine, { ...options, reducedMotion: 'reduce' }, 15000)
      await page.locator('.aq-browser video').waitFor()
      const panel = page.locator('.camera-dock > .dock-base')
      const stage = page.locator('.aq-browser')
      const area = page.locator('[data-drag-surface]')
      const lounge = page.locator('.aqua-window')
      let unchanged = await watchStage(page)
      const browser = await stage.boundingBox()
      const dock = await panel.boundingBox()
      assert.ok(dock.x < browser.x + browser.width && dock.y < browser.y + browser.height)
      assert.ok(await panel.evaluate(node => {
        const rect = node.getBoundingClientRect()
        return node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
      }))
      const peer = panel.locator('video').nth(1)
      await peer.evaluate(video => {
        Object.defineProperties(video, { videoWidth: { value: 540 }, videoHeight: { value: 960 } })
        video.dispatchEvent(new Event('resize'))
      })
      await unchanged('Participant rotation')
      const feed = await peer.boundingBox()
      assert.ok(feed.height > feed.width)

      if (engine === chromium && options.isMobile) {
        const cdp = await page.context().newCDPSession(page)
        const tile = panel.locator('li').first()
        const before = await tile.boundingBox()
        await pinchPanel(page, cdp, tile, [20, 24, 28])
        await unchanged('Camera pinch')
        assert.ok((await tile.boundingBox()).width > before.width)
        await pinchPanel(page, cdp, tile, [42, 24, 12, 5])
        await unchanged('Shrink to thumbnail')
        const thumbnail = await tile.boundingBox()
        assert.ok(thumbnail.width > 0 && thumbnail.width <= 48, JSON.stringify(thumbnail))
        await page.getByRole('button', { name: 'Expand browser stream' }).tap()
        const speaker = page.locator('.aq-unit .camera-tile')
        await speaker.waitFor()
        assert.equal((await speaker.boundingBox()).width, thumbnail.width)
        await pinchPanel(page, cdp, speaker, [8, 15, 24])
        assert.ok((await speaker.boundingBox()).width > 100)
        await pinchPanel(page, cdp, speaker, [40, 24, 12, 5])
        assert.equal((await speaker.boundingBox()).width, thumbnail.width)
        await page.evaluate(() => document.exitFullscreen())
        await speaker.waitFor({ state: 'detached' })
        await tile.locator('video').waitFor()
        assert.equal((await tile.boundingBox()).width, thumbnail.width)
        await page.evaluate(() => { sizes.length = 0 })
        await page.setViewportSize({ width: 874, height: 402 })
        await page.waitForFunction(() => sizes.some(size => size.width > size.height))
        unchanged = await watchStage(page)
        assert.equal((await tile.boundingBox()).width, thumbnail.width)
      }

      const before = await panel.boundingBox()
      const portrait = page.viewportSize().width < 600
      const edge = portrait ? 'n' : 'w'
      await panel.locator('[data-edge=' + edge + ']').press(portrait ? 'Shift+ArrowUp' : 'Shift+ArrowLeft')
      await unchanged('First panel edge resize')
      const after = await panel.boundingBox()
      assert.ok(portrait ? after.height > before.height : after.width > before.width)

      await page.getByRole('button', { name: 'Maximize Lounge' }).click()
      await page.waitForFunction(() => document.querySelector('.aqua-window').dataset.zoom === 'true')
      assert.deepEqual(await lounge.boundingBox(), await area.boundingBox())
      await page.waitForFunction(() => sizes.length)
      const maximized = await watchStage(page)
      await panel.locator('[data-edge=w]').press('Shift+ArrowRight')
      await maximized('Camera resize over maximized Lounge')
      const box = await panel.boundingBox()
      await page.mouse.move(box.x + 4, box.y + 4)
      await page.mouse.down()
      await page.mouse.move(box.x + box.width - 2, box.y + box.height - 2, { steps: 5 })
      await page.mouse.up()
      await maximized('Shrink participant panel')
      const tiny = await panel.boundingBox()
      assert.ok(tiny.width <= 112 && tiny.height <= 58, JSON.stringify(tiny))
      const video = await panel.locator('video').first().boundingBox()
      assert.ok(video.width > 0 && video.height > 0)
      await panel.getByRole('button', { name: 'Show call controls' }).click()
      await panel.getByRole('button', { name: 'Mute mic' }).click({ trial: true })
      await panel.getByRole('button', { name: 'Hide call controls' }).click()
      assert.deepEqual(await panel.boundingBox(), tiny)
      await maximized('Toggle small panel controls')
    })
  }
  for (const hasTouch of [false, true]) {
    await t.test('compact camera corners accept ' + (hasTouch ? 'taps' : 'clicks'), async t => {
      const page = await load(t, chromium, { viewport: { width: 800, height: 568 }, hasTouch, reducedMotion: 'reduce' }, 15000)
      const panel = page.locator('.camera-dock > .dock-base')
      await page.getByRole('button', { name: 'Stop Browser' }).click()
      await panel.getByRole('button', { name: 'Share tab' }).waitFor()
      assert.equal(await panel.locator('.camera-controls button:visible').count(), 5)
      async function press(name, left) {
        const box = await panel.getByRole('button', { name, exact: true }).boundingBox()
        const x = box.x + (left ? 5 : box.width - 5)
        const y = box.y + box.height - 5
        if (hasTouch) await page.touchscreen.tap(x, y)
        else await page.mouse.click(x, y)
      }
      await press('Mute mic', true)
      await panel.getByRole('button', { name: 'Unmute mic' }).waitFor()
      await press('Leave call', false)
      await page.waitForFunction(() => window.leaves === 1)
    })
  }
})

test('a paused browser resumes locally without activating the old page', async t => {
  const load = await serveFixture(t, 'recover-browser', `
    import { BrowserCall } from '/src/features/rooms/media/browser-call.ts'
    import { bindControls } from '/src/features/browser/use-control-pad.ts'
    import { bindZoom } from '/src/features/browser/view-zoom.ts'
    const video = document.querySelector('video')
    const pad = video.parentElement
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    let n = 0
    const timer = setInterval(() => context.fillRect(n++ % 200, 0, 1, 20), 100)
    video.srcObject = canvas.captureStream(10)
    video.play().catch(() => {})
    window.sent = []
    const call = new BrowserCall(null, 'room', () => {})
    call.room = { localParticipant: {
      async publishData(payload) { sent.push(JSON.parse(new TextDecoder().decode(payload)).type) }
    } }
    call.update({ phase: 'connected', browserInputIdentity: 'input-browser-test' })
    window.pausedInputs = []
    const recordPause = event => {
      if (event.isTrusted && video.paused) pausedInputs.push(event.type)
    }
    pad.addEventListener('pointerdown', recordPause, true)
    pad.addEventListener('keydown', recordPause, true)
    // WebKit can resume the stream between page.evaluate and the trusted input.
    window.pauseBefore = type => {
      video.pause()
      window.addEventListener(type, () => video.pause(), { capture: true, once: true })
    }
    const stop = call.watchBrowserHealth(video, () => {})
    const controls = bindControls(pad, call.sendBrowserInput)
    const zoom = bindZoom(pad, call.sendBrowserInput)
    window.queue = () => {
      pad.dispatchEvent(new WheelEvent('wheel', { clientX: 20, clientY: 20, deltaY: 40 }))
      pad.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: 5, clientY: 5 }))
    }
    window.hide = hidden => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: hidden })
      document.dispatchEvent(new Event('visibilitychange'))
    }
    window.addEventListener('pagehide', () => {
      stop()
      controls()
      zoom()
      clearInterval(timer)
      video.srcObject.getTracks().forEach(track => track.stop())
    })
  `, '<div tabindex="0" style="touch-action:none"><video muted playsinline></video></div>')
  for (const engine of [chromium, webkit]) await t.test(engine.name(), async t => {
    const page = await load(t, engine, { hasTouch: true }, 10000)
    const video = page.locator('video')
    const running = () => page.waitForFunction(() => {
      const el = document.querySelector('video')
      return el.videoWidth && !el.paused && el.readyState >= 2
    })
    const inputs = () => page.evaluate(() => window.sent.splice(0))
    await running()
    await video.tap()
    assert.deepEqual(await inputs(), ['click_normalized'])
    await page.evaluate(() => {
      queue()
      hide(true)
      hide(false)
      return new Promise(requestAnimationFrame)
    })
    assert.deepEqual(await inputs(), [])
    await video.evaluate(() => {
      pauseBefore('pointerdown')
      queue()
    })
    await video.tap()
    await running()
    assert.deepEqual(await inputs(), [])
    await video.evaluate(() => pauseBefore('keydown'))
    await page.locator('div').focus()
    await page.keyboard.press('Enter')
    await running()
    assert.deepEqual(await page.evaluate(() => pausedInputs), ['pointerdown', 'keydown'])
    assert.deepEqual(await inputs(), [])
    await video.tap()
    assert.deepEqual(await inputs(), ['click_normalized'])
  })
})
