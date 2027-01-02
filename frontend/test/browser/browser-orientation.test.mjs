import { checkCameraEdges, checkFullscreenEdges, checkCallTooltips, checkFeeds, checkCameraToggle, checkResizedKeyboard, checkPanelDrag, pinchPanel } from './participant-videos.mjs'
import { checkDockBounds, checkPanelEdges } from './participant-resize.mjs'
import { checkChatKeyboard } from './chat-keyboard.mjs'
import { checkTouchTarget } from './touch-target.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium, devices, webkit } from 'playwright-core'
import { ratio, pixels, background, foreground } from '../../scripts/contrast.mjs'
import { serveFixture } from './fixture.mjs'
import { fixture } from './screening-fixture.mjs'

async function open(t, browserType, options = {}) {
  const load = await serveFixture(t, 'orientation', fixture, '<main></main>')
  const page = await load(t, browserType, { ...options, reducedMotion: 'reduce' }, 8000)
  await page.locator('[data-screening=true] .aq-browser video').waitFor()
  return page
}

async function checkVideoAttachments(page, dockVideos, stageVideos) {
  await page.waitForFunction(expected => window.attachedVideos.size === expected &&
    [...window.attachedVideos].every(video => video.isConnected), dockVideos + stageVideos)
  assert.equal(await page.locator('.camera-dock video').count(), dockVideos)
  assert.equal(await page.locator('.aq-browser video').count(), stageVideos)
}

test('shared browser stays unobstructed and maps taps across mobile rotation', async t => {
  const page = await open(t, webkit, devices['iPhone 15'])
  const pad = page.locator('.aq-browser [role=group]')
  await pad.waitFor()
  await page.waitForLoadState('networkidle')
  let letterbox = false
  for (const [width, height] of [[393, 852], [852, 393], [320, 568], [568, 320]]) {
    await page.setViewportSize({ width, height })
    await page.getByRole('button', { name: 'Show keyboard' }).waitFor()
    await page.waitForFunction(() => {
      const view = document.querySelector('.aq-browser').getBoundingClientRect()
      const size = window.sizes.at(-1)
      return size && Math.abs(size.width / size.height - view.width / view.height) < 0.02
    })
    const box = await pad.boundingBox()
    assert.ok(box.width > 0 && Math.abs(box.width - box.height * 16 / 9) < 1)
    const rail = await page.locator('.aq-rail').boundingBox()
    assert.ok(rail.y >= box.y + box.height - 1)
    const view = await page.locator('.aq-browser').boundingBox()
    const showControls = page.getByRole('button', { name: 'Show call controls' })
    await showControls.waitFor()
    const leave = page.getByRole('button', { name: 'Leave call' })
    assert.equal(await leave.isVisible(), false)
    if (box.x - view.x > 6 || box.y - view.y > 6) {
      await page.touchscreen.tap(Math.round(view.x + 3), Math.round(view.y + 3))
      assert.deepEqual(await page.evaluate(() => inputs), [])
      letterbox = true
    }
    await page.touchscreen.tap(Math.round(box.x + box.width * 0.75), Math.round(box.y + box.height * 0.8))
    const events = await page.evaluate(() => inputs.splice(0))
    assert.equal(events.length, 1, JSON.stringify({ width, height, box, view, target: await page.evaluate(b => { const node = document.elementFromPoint(b.x+b.width*0.75,b.y+b.height*0.8); return node && node.outerHTML.slice(0,250) }, box) }))
    assert.equal(events[0].type, 'click_normalized')
    assert.ok(Math.abs(events[0].data.x - 0.75) < 0.01 && Math.abs(events[0].data.y - 0.8) < 0.01)
    await showControls.tap()
    await leave.waitFor()
    await page.getByRole('button', { name: 'Hide call controls' }).tap()
    await leave.waitFor({ state: 'hidden' })
  }
  assert.ok(letterbox)
})

test('live camera controls, browser stop, call leave and spectator permissions', async t => {
  const page = await open(t, chromium)
  await page.waitForFunction(() => sizes.length)
  const desktop = await page.locator('.aq-browser').boundingBox()
  const size = await page.evaluate(() => sizes.at(-1))
  assert.ok(Math.abs(size.width / size.height - desktop.width / desktop.height) < 0.02)
  const button = name => page.getByRole('button', { name, exact: true })
  assert.equal(await button('Pinch to zoom').count(), 0)
  const cameras = page.locator('.camera-tile video')
  assert.equal(await cameras.count(), 2)
  await page.locator('.camera-tile').last().hover()
  await button('Pin Maya').click()
  await page.locator('.camera-tile').last().hover()
  await button('Unpin Maya').click()
  await page.locator('.camera-tile').last().hover()
  await button('Hide Maya video').click()
  assert.equal(await cameras.count(), 1)
  await button('Show Maya video').click()
  await button('Mute mic').click()
  await button('Unmute mic').click()
  await button('Turn camera off').click()
  assert.equal(await cameras.count(), 1)
  await button('Turn camera on').click()
  assert.equal(await cameras.count(), 2)
  await button('Room chat').click()
  await page.getByText('Live chat').waitFor()
  await button('Stop Browser').click()
  await page.getByText('Lobby').waitFor()
  await button('Leave call').click()
  await page.waitForFunction(() => window.leaves === 1)
  await page.goto(page.url() + '?viewer')
  await page.locator('[data-screening=true] .aq-browser video').waitFor()
  await page.waitForLoadState('networkidle')
  assert.deepEqual(await page.evaluate(() => sizes), [])
  const stream = page.locator('.aq-browser video')
  await stream.evaluate(el => {
    Object.defineProperties(el, { videoWidth: { value: 390 }, videoHeight: { value: 844 } })
    el.dispatchEvent(new Event('resize'))
  })
  await page.waitForFunction(() => {
    const video = document.querySelector('.aq-browser video')
    return Math.abs(video.clientWidth / video.clientHeight - 390 / 844) < 0.01
  })
  assert.equal(await button('Stop Browser').count(), 0)
  assert.equal(await page.locator('.aq-browser [role=group]').count(), 0)
})

test('fullscreen options accept one edge tap over the stream, including with the keyboard open', async t => {
  const load = await serveFixture(t, 'orientation', fixture, '<main></main>')
  for (const engine of [chromium, webkit]) {
    await t.test(engine.name(), async t => {
      const page = await load(t, engine, { viewport: { width: 320, height: 568 },
        isMobile: true, hasTouch: true, reducedMotion: 'reduce' }, 15000)
      if (engine === webkit) await page.evaluate(() => Object.defineProperty(document, 'fullscreenEnabled', { value: false }))
      const button = name => page.getByRole('button', { name, exact: true })
      const options = button('Video options')
      const peer = await page.locator('.camera-dock video[aria-label="Maya camera"]').elementHandle()
      await button('Expand browser stream').tap()
      await options.waitFor()
      await checkVideoAttachments(page, 0, 2)
      assert.ok(await peer.evaluate(el => el.attachments === 1 && el.closest('.aq-browser') !== null))
      for (const [width, height] of [[320, 568], [844, 390], [390, 844]]) {
        await page.setViewportSize({ width, height })
        await checkTouchTarget(options)
        const box = await options.boundingBox()
        await page.touchscreen.tap(box.x + box.width / 2 + 21, box.y + box.height / 2 + 21)
        await button('Room chat').waitFor()
        assert.equal(await options.getAttribute('aria-expanded'), 'true')
        await button('Room chat').tap()
        await button('Close room chat').tap()
        await button('Show keyboard').tap()
        await button('Hide keyboard').waitFor()
        await options.tap()
        await button('Room chat').waitFor({ state: 'hidden' })
        assert.equal(await options.getAttribute('aria-expanded'), 'false')
        assert.deepEqual(await page.evaluate(() => inputs), [])
      }
      await options.tap()
      await button('Exit fullscreen').tap()
      await button('Expand browser stream').waitFor()
      await checkVideoAttachments(page, 2, 1)
      assert.ok(await peer.evaluate(el => el.attachments === 1 && el.closest('.camera-dock') !== null))
      assert.deepEqual(await page.evaluate(() => inputs), [])
    })
  }
})

test('participant video resizes in the dock, clamps on rotation and keeps its size across fullscreen', async t => {
  const load = await serveFixture(t, 'screening', fixture, '<main></main>', ['src/application/service/service.tsx'])
  const page = await load(t, chromium, { viewport: { width: 402, height: 874 },
    isMobile: true, hasTouch: true, reducedMotion: 'reduce' }, 15000)
  const button = name => page.getByRole('button', { name, exact: true })
  const tile = page.locator('.camera-dock li').first()
  const camera = page.locator('.aq-unit .camera-tile')
  const cdp = await page.context().newCDPSession(page)
  const pinch = (target, gaps) => pinchPanel(page, cdp, target, gaps)
  const panel = page.locator('.camera-dock > .dock-base')
  await tile.waitFor()
  await checkFeeds(page)
  const small = await tile.boundingBox()
  const start = await panel.boundingBox()
  await pinch(tile, [20, 24, 28])
  const middle = await tile.boundingBox()
  await checkResizedKeyboard(page, panel)
  await pinch(tile, [9, 15, 23, 33, 48])
  const big = await tile.boundingBox()
  assert.ok(middle.width > small.width + 5 && big.width > middle.width + 5, JSON.stringify({ small, middle, big }))
  assert.ok(big.width > small.width * 1.6 && big.width >= 402 * .7)
  const enlarged = await panel.boundingBox()
  assert.ok(enlarged.height > start.height + 40 && enlarged.width >= 402 * .9, JSON.stringify({ start, enlarged }))
  const feed = await tile.locator('video').boundingBox()
  assert.ok(Math.abs(feed.width - big.width) < 1 && Math.abs(feed.width / feed.height - 16 / 9) < .01)
  await button('Show call controls').tap()
  for (const [width, height] of [[568, 320], [390, 844], [320, 568], [402, 874]]) {
    await page.setViewportSize({ width, height })
    assert.equal(await button('Resize participant videos').isVisible(), false)
    await checkTouchTarget(button('Leave call'))
    await checkTouchTarget(button('Mute mic'))
    const bounds = await panel.boundingBox()
    assert.ok(bounds.x >= -1 && bounds.y >= -1 && bounds.x + bounds.width <= width + 1 && bounds.y + bounds.height <= height + 1,
      JSON.stringify({ width, height, bounds }))
  }
  await button('Mute mic').tap()
  await button('Unmute mic').tap()
  await button('Hide call controls').tap()
  const self = await page.locator('.camera-dock video[aria-label="You camera"]').elementHandle()
  await button('Pin You').tap()
  await button('Expand browser stream').tap()
  await camera.getByLabel('You camera').waitFor()
  assert.equal(await camera.locator(':scope > span').evaluate(el => getComputedStyle(el).opacity), '1')
  await checkVideoAttachments(page, 0, 2)
  assert.ok(await self.evaluate(el => el.attachments === 1 && el.closest('.aq-browser') !== null))
  const full = await camera.boundingBox()
  const available = await page.locator('.aq-float-area:has(.camera-tile)').boundingBox()
  assert.ok(Math.abs(full.width - available.width) < 1, JSON.stringify({ full, available }))
  await pinch(camera, [50, 27, 19, 10, 5])
  assert.equal((await camera.boundingBox()).width, 48)
  await pinch(camera, [5, 15, 23, 33, 48])
  assert.ok(Math.abs((await camera.boundingBox()).width - full.width) < 1)
  await button('Video options').tap()
  await button('Exit fullscreen').tap()
  await button('Expand browser stream').waitFor()
  await checkVideoAttachments(page, 8, 1)
  assert.ok(await self.evaluate(el => el.attachments === 1 && el.closest('.camera-dock') !== null))
  assert.ok(Math.abs((await tile.boundingBox()).width - big.width) < 1)
  const captions = () => panel.locator('.camera-tile > span').evaluateAll(labels =>
    labels.map(label => getComputedStyle(label).opacity))
  assert.equal(await panel.locator('.camera-tile[data-pinned] > span').count(), 1)
  assert.deepEqual(await captions(), Array(8).fill('1'))
  await pinch(tile, [37, 27, 19, 10, 6])
  assert.ok((await tile.boundingBox()).width <= 50)
  assert.deepEqual(await captions(), Array(8).fill('0'))
  await button('Show call controls').tap()
  assert.deepEqual(await captions(), Array(8).fill('1'))
  await button('Hide call controls').tap()
  assert.deepEqual(await captions(), Array(8).fill('0'))
  await pinch(tile, [9, 15, 23, 28])
  assert.ok((await tile.boundingBox()).width > 128)
  assert.deepEqual(await captions(), Array(8).fill('1'))
  await checkPanelDrag(page, cdp, panel, tile)
  await checkPanelEdges(page, panel, cdp)
  await checkResizedKeyboard(page, panel)
  assert.deepEqual(await page.evaluate(() => [inputs, leaves]), [[], 0])
})

test('desktop window drag handle leaves the full expand button clickable', async t => {
  const load = await serveFixture(t, 'screening', fixture, '<main></main>', ['src/application/service/service.tsx'])
  const page = await load(t, chromium, { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }, 15000)
  const expand = page.getByRole('button', { name: 'Expand browser stream' })
  await expand.waitFor()
  const handle = await page.locator('.aqua-window .window-move').boundingBox()
  assert.ok(handle.width > 0 && handle.y + handle.height <= (await expand.boundingBox()).y)
  await expand.click()
  await page.waitForFunction(() => document.fullscreenElement)
})

test('native fullscreen keeps a draggable camera and restores the dock on exit', async t => {
  const page = await open(t, chromium)
  const camera = page.locator('.aq-unit video[aria-label="Maya camera"]')
  await page.getByRole('button', { name: 'Room chat' }).click()
  await page.getByRole('button', { name: 'Close room chat' }).click()
  const stage = page.locator('.aq-browser')
  const hits = await stage.evaluate(element => {
    const { left, top, right, bottom } = element.getBoundingClientRect()
    const hit = (x, y) => element.contains(document.elementFromPoint(x, y))
    return [hit(left + 1, top + 1), hit(right - 1, bottom - 1), hit(left + 18, top + 18)]
  })
  assert.deepEqual(hits, [false, false, true])
  await page.getByRole('button', { name: 'Expand browser stream' }).click()
  await page.waitForFunction(() => document.fullscreenElement)
  await camera.waitFor()
  await checkVideoAttachments(page, 0, 2)
  await page.evaluate(() => window.setMayaCamera(false))
  await checkFullscreenEdges(page)
  await checkVideoAttachments(page, 0, 2)
  await page.evaluate(() => window.setMayaCamera(true))
  await camera.waitFor()
  await checkVideoAttachments(page, 0, 2)
  const options = page.getByRole('button', { name: 'Video options' })
  assert.deepEqual(await page.locator('.aq-browser').boundingBox(), await page.locator('.aq-unit').boundingBox())
  await options.click()
  await page.getByRole('button', { name: 'Exit fullscreen' }).waitFor()
  await options.click()
  const before = await camera.boundingBox()
  await page.mouse.move(before.x + 30, before.y + 30)
  await page.mouse.down()
  await page.mouse.move(before.x - 70, before.y - 70)
  await page.mouse.up()
  assert.ok((await camera.boundingBox()).x < before.x - 80)
  assert.deepEqual(await page.evaluate(() => inputs), [])
  await page.evaluate(() => document.exitFullscreen())
  await camera.waitFor({ state: 'detached' })
  await checkVideoAttachments(page, 2, 1)
  const restored = page.locator('.camera-dock video[aria-label="Maya camera"]')
  await restored.hover()
  await page.getByRole('button', { name: 'Hide Maya video' }).click()
  await page.getByRole('button', { name: 'Expand browser stream' }).click()
  await page.locator('.aq-unit video[aria-label="You camera"]').waitFor()
  assert.equal(await camera.count(), 0)
})

test('desktop fallback restores the same camera after a popover closes and reopens', async t => {
  const load = await serveFixture(t, 'screening', fixture, '<main></main>', ['src/application/service/service.tsx'])
  for (const engine of [webkit, chromium]) {
    await t.test(engine.name(), async t => {
      const page = await load(t, engine, { viewport: { width: 320, height: 568 },
        isMobile: true, hasTouch: true, reducedMotion: 'reduce' }, 15000)
      await page.evaluate(() => Object.defineProperty(document, 'fullscreenEnabled', { value: false }))
      const button = name => page.getByRole('button', { name, exact: true })
      const expand = button('Expand browser stream')
      await expand.waitFor()
      const peer = await page.locator('.camera-dock video[aria-label="Maya with a long display name camera"]').elementHandle()
      for (const dismiss of ['browser', 'menu']) {
        await expand.tap()
        const options = button('Video options')
        await options.waitFor()
        assert.ok(await peer.evaluate(el => el.attachments === 1 && el.closest('.aq-unit:popover-open') !== null))
        await options.tap()
        await button('Room chat').tap()
        await button('Close room chat').tap()
        if (dismiss === 'browser') await page.locator('.aq-unit').evaluate(el => el.hidePopover())
        else await button('Exit fullscreen').tap()
        await expand.waitFor()
        assert.ok(await peer.evaluate(el => el.attachments === 1 && el.closest('.camera-dock') !== null))
        assert.deepEqual(await page.evaluate(() => inputs), [])
      }
    })
  }
})

test('iPhone can enlarge and pinch the stream, and the console slider sets media gain', async t => {
  const load = await serveFixture(t, 'screening', fixture, '<main></main>', ['src/application/service/service.tsx'])
  const page = await load(t, webkit, {
    ...devices['iPhone 15'], viewport: { width: 393, height: 852 }, reducedMotion: 'reduce',
  }, 10000)
  const button = name => page.getByRole('button', { name, exact: true })
  const volume = page.getByRole('slider', { name: 'Volume' })
  await page.waitForFunction(() => window.mediaVolume === 0.65)
  await volume.fill('0')
  await page.waitForFunction(() => window.mediaVolume === 0)
  await volume.fill('100')
  await page.waitForFunction(() => window.mediaVolume === 1)
  await page.evaluate(() => Object.defineProperty(document, 'fullscreenEnabled', { value: false }))
  const unit = page.locator('.aq-unit')
  await button('Pin Guest 2').evaluate(el => el.closest('li').scrollIntoView({ inline: 'center' }))
  await checkTouchTarget(button('Pin Guest 2'))
  await checkTouchTarget(button('Hide Guest 2 video'))
  await button('Pin Guest 2').tap()
  await button('Expand browser stream').tap()
  const options = button('Video options')
  await options.waitFor()
  for (const [width, height] of [[393, 852], [852, 393], [320, 568]]) {
    await page.setViewportSize({ width, height })
    await page.screenshot({ path: process.env.SHIBA_CAPTURE_DIR && process.env.SHIBA_CAPTURE_DIR + '/iphone-expanded-' + width + '.png' })
    assert.equal(await unit.evaluate(el => el.matches(':popover-open')), true)
    await unit.locator('video[aria-label="Guest 2 camera"]').waitFor()
    assert.deepEqual(await unit.boundingBox(), { x: 0, y: 0, width, height })
    assert.deepEqual(await unit.locator('.aq-browser').boundingBox(), { x: 0, y: 0, width, height })
    assert.equal(await button('Stop Browser').isVisible(), false)
    await options.tap()
    await button('Stop Browser').waitFor()
    await button('Room chat').tap()
    await button('Close room chat').tap()
    await options.tap()
    assert.equal(await button('Room chat').isVisible(), false)
  }
  assert.equal(await button('Pinch to zoom').count(), 0)
  const video = unit.getByLabel('Shared browser video')
  const original = await video.boundingBox()
  const pinch = (from, to) => video.evaluate((video, [start, end]) => {
    window.inputs.length = 0
    const pad = video.parentElement
    const { x, y, width, height } = video.getBoundingClientRect()
    const center = x + width / 2
    const touch = (type, id, offset) => pad.dispatchEvent(new PointerEvent(type, {
      pointerType: 'touch', pointerId: id, clientX: center + offset, clientY: y + height / 2,
    }))
    touch('pointerdown', 1, -start)
    touch('pointerdown', 2, start)
    touch('pointermove', 1, -end)
    touch('pointermove', 2, end)
    touch('pointerup', 1, -end)
    touch('pointerup', 2, end)
  }, [from, to])
  await pinch(20, 40)
  assert.ok((await video.boundingBox()).width >= original.width * 1.99)
  assert.deepEqual(await page.evaluate(() => inputs), [])
  const stage = await unit.locator('.aq-browser').boundingBox()
  await page.touchscreen.tap(stage.x + stage.width / 2, stage.y + stage.height / 2)
  assert.equal(await page.evaluate(() => inputs[0] && inputs[0].type), 'click_normalized')
  await button('Hide keyboard').waitFor()
  assert.equal(await button('Stop Browser').isVisible(), false)
  const passed = await page.evaluate(() => inputs.length)
  await options.tap()
  await button('Exit fullscreen').waitFor()
  assert.equal(await page.evaluate(() => inputs.length), passed)
  await options.tap()
  if (await button('Hide keyboard').isVisible()) await button('Hide keyboard').tap()
  await pinch(40, 20)
  assert.ok(Math.abs((await video.boundingBox()).width - original.width) < 1)
  await options.tap()
  await button('Exit fullscreen').tap()
  assert.equal(await unit.evaluate(el => el.matches(':popover-open')), false)
})

test('screening keeps controls and floating chat usable over bright video', async t => {
  const load = await serveFixture(t, 'screening', fixture, '<main></main>', [
    'src/application/lounge/aqua/live-chat.tsx', 'src/application/service/service.tsx',
  ])
  for (const [engine, options, sizes] of [
    [chromium, {}, [[1320, 840], [810, 460]]],
    [webkit, devices['iPhone 15'], [[393, 852], [852, 393], [320, 568], [568, 320]]],
    [webkit, devices['iPad Pro 11'], [[834, 1194], [1194, 834]]],
  ]) {
    const [width, height] = sizes[0]
    const page = await load(t, engine, { ...options, viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: 'reduce' }, 15000)
    await page.route('**/api/lounge-icons*', route => route.fulfill({ json: {} }))
    const tile = page.locator('.camera-tile').first()
    await tile.waitFor()
    await page.addStyleTag({ content: '.camera-tile video { background: white }' })
    const button = name => page.getByRole('button', { name, exact: true })
    const chat = button('Room chat')
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      const showControls = button('Show call controls')
      if (await showControls.isVisible()) await showControls.click()
      const corner = await chat.evaluate(el => ({ x: el.clientWidth - 6, y: el.clientHeight - 6 }))
      await chat.click({ position: corner })
      await page.locator('.aq-float .aq-bubble').waitFor()
      await page.waitForFunction(() => {
        const rail = document.querySelector('.aq-rail')
        return rail.offsetHeight === parseFloat(getComputedStyle(rail).getPropertyValue('--aq-rail-height'))
      })
      const bounds = await page.evaluate(() => {
        const rect = selector => document.querySelector(selector).getBoundingClientRect()
        const rail = rect('.aq-rail'), panel = rect('.aq-float'), input = rect('.aq-compose')
        const camera = document.querySelectorAll('.camera-dock > .dock-base, .camera-controls button, .camera-toggle button')
        const collision = Array.from(camera).some(node => {
          const area = node.getBoundingClientRect()
          return [rect('.aq-float .aq-heading'), input].some(chat =>
            area.left < chat.right && area.right > chat.left && area.top < chat.bottom && area.bottom > chat.top)
        })
        return {
          collision,
          railOverflow: document.querySelector('.aq-rail').scrollWidth - document.querySelector('.aq-rail').clientWidth,
          controlsOverlap: rect('.camera-actions').bottom > rect('.camera-tile > span').top,
          clipped: input.bottom > panel.bottom || input.right > panel.right || panel.bottom > rail.top,
          hidden: rect('.camera-controls [aria-label="Leave call"]').bottom > innerHeight || rail.bottom > innerHeight,
          logHeight: rect('.aq-log').height,
        }
      })
      assert.ok(!bounds.collision && bounds.railOverflow <= 1 && !bounds.controlsOverlap && !bounds.clipped && !bounds.hidden && bounds.logHeight > 0,
        width + 'x' + height + ' ' + JSON.stringify(bounds))
      if (options.hasTouch) await checkTouchTarget(button('Close room chat'))
      if (width === sizes[0][0]) {
        for (const theme of ['dark', 'light']) {
          await page.locator('[data-lounge-theme]').evaluate((node, value) => { node.dataset.loungeTheme = value }, theme)
          if (options.hasTouch) {
            const mark = button('Resize Lounge from bottom right').locator('svg')
            assert.ok(ratio(await foreground(mark), background(await pixels(mark))) >= 3, theme + ' resize grip')
          }
          for (const [name, target] of [
            ['name', tile.locator(':scope > span')], ['leave', button('Leave call')],
            ['stop', button('Stop Browser').locator('.analog-keycap')], ['title', page.locator('.aq-float .aq-heading')],
          ]) {
            const contrast = ratio(await foreground(target), background(await pixels(target)))
            assert.ok(contrast >= 4.5, [width, theme, name, contrast].join(' '))
          }
        }
      }
      const field = page.getByRole('textbox', { name: 'Message' })
      if (await button('Hide call controls').isVisible()) {
        for (const name of ['Mute mic', 'Turn camera off', 'Leave call', 'Hide call controls']) await checkTouchTarget(button(name))
        const chat = page.locator('.aq-float')
        const original = await chat.boundingBox()
        await button('Hide call controls').tap()
        assert.deepEqual(await chat.boundingBox(), original)
        await checkTouchTarget(showControls)
        await showControls.tap()
        assert.deepEqual(await chat.boundingBox(), original)
      }
      if (width === 320 || width === 568) await checkChatKeyboard(field, width === 320 ? 302 : 156)
      await field.fill('Keep this draft')
      await button('Close room chat').click()
      assert.equal(await chat.getAttribute('aria-pressed'), 'false')
      await chat.click()
      assert.equal(await field.inputValue(), 'Keep this draft')
      await chat.click()
      if (await button('Show keyboard').isVisible()) {
        await button('Show keyboard').tap()
        await button('Enter').tap()
        await button('Hide keyboard').tap()
        await button('Show keyboard').waitFor()
      }
    }
    await page.close()
  }
})

test('mobile keyboard keeps the shared page stable and restores the stage on native dismissal', async t => {
  const load = await serveFixture(t, 'screening', fixture, '<main></main>', [
    'src/application/lounge/aqua/live-chat.tsx', 'src/application/service/service.tsx',
  ])
  const page = await load(t, webkit, { ...devices['iPhone 15'], viewport: { width: 402, height: 874 }, reducedMotion: 'reduce' }, 12000)
  await page.waitForFunction(() => window.sizes && window.sizes.length)
  const stage = page.locator('.aq-browser')
  const panel = page.locator('.camera-dock > .dock-base')
  const panelBefore = await panel.boundingBox()
  const initial = await stage.boundingBox()
  const keyboard = page.getByLabel('Shared browser keyboard')
  const viewport = height => page.evaluate(height => {
    Object.defineProperty(visualViewport, 'height', { configurable: true, value: height || innerHeight })
    visualViewport.dispatchEvent(new Event('resize'))
  }, height)
  await page.evaluate(() => {
    const video = document.querySelector('.aq-browser video')
    const { width, height } = sizes.at(-1)
    Object.defineProperties(video, { videoWidth: { value: width }, videoHeight: { value: height } })
    video.dispatchEvent(new Event('resize'))
    sizes.length = 0
  })
  for (const blur of [false, true]) {
    await stage.locator('video').tap()
    await page.getByRole('button', { name: 'Hide keyboard' }).waitFor()
    await viewport(415)
    await page.waitForTimeout(400)
    const smaller = await stage.boundingBox()
    assert.ok(smaller.height < initial.height)
    const video = await stage.locator('video').boundingBox()
    assert.ok(video.y >= smaller.y - 1 && video.y + video.height <= smaller.y + smaller.height + 1)
    assert.deepEqual(await page.evaluate(() => sizes), [])
    await checkCameraToggle(page, keyboard, panel)
    await checkVideoAttachments(page, 8, 1)
    if (blur) await keyboard.blur()
    await viewport(0)
    await page.getByRole('button', { name: 'Show keyboard' }).waitFor()
    await page.waitForTimeout(350)
    assert.deepEqual(await stage.boundingBox(), initial)
    assert.deepEqual(await panel.boundingBox(), panelBefore)
    assert.ok(await panel.locator('video').evaluateAll(videos => videos.every(el => el.attachments === 1 && el.clientWidth > 0)))
    assert.deepEqual(await page.evaluate(() => sizes), [])
  }
  await checkPanelEdges(page, panel)
  await page.setViewportSize({ width: 852, height: 393 })
  await page.waitForFunction(() => sizes.some(size => size.width > size.height))
})

test('camera glass follows the dock clip and keeps reduced-motion tiles visible', async t => {
  const load = await serveFixture(t, 'screening', fixture, '<main></main>', ['src/application/service/service.tsx'])
  const page = await load(t, chromium, { viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' }, 15000)
  const dock = page.locator('.camera-dock > .dock-base')
  const glass = () => dock.evaluate(el => getComputedStyle(el).backdropFilter)
  const tile = dock.locator('.camera-tile').first()
  await tile.hover({ trial: true })
  assert.ok((await glass()).includes('blur('))
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await tile.hover({ trial: true })
  assert.equal(await glass(), 'none')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await tile.hover({ trial: true })
  assert.ok((await glass()).includes('blur('))
  await checkCameraEdges(page, dock)
})
test('camera dock reaches both edges and stays at the right edge on resize', async t => {
  const load = await serveFixture(t, 'screening', fixture, '<main></main>', ['src/application/service/service.tsx'])
  const page = await load(t, chromium, { viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' }, 15000)
  const dock = page.locator('.camera-dock > .dock-base')
  await dock.locator('video').first().waitFor()
  await checkPanelEdges(page, dock)
  await checkDockBounds(page, dock)
})

test('call transitions retain camera tiles and distinguish active sharing from hover', async t => {
  const page = await open(t, chromium)
  const dock = page.locator('.camera-dock > .dock-base')
  const update = changes => page.evaluate(value => window.changeCall(value), changes)
  const height = () => dock.evaluate(node => node.offsetHeight)
  const leave = dock.getByRole('button', { name: 'Leave call' })
  const connected = await height()
  await update({ phase: 'reconnecting', cameras: [], video: null, browserOnline: false })
  await dock.getByText('Reconnecting…').waitFor()
  assert.ok(await leave.isEnabled())
  assert.equal(await dock.locator('video').count(), 0)
  assert.equal(await height(), connected)
  await leave.click()
  await dock.waitFor({ state: 'hidden' })
  await page.waitForFunction(() => window.leaves === 1)
  await update({ phase: 'connecting' })
  await dock.getByText('Connecting…').waitFor()
  const joining = await height()
  await update({ phase: 'connected', cameras: [{ id: 'local', name: 'You' }], microphone: true, camera: false })
  await dock.getByText('You').waitFor()
  assert.equal(await height(), joining)
  const mic = dock.getByRole('button', { name: 'Mute mic', exact: true })
  const camera = dock.getByRole('button', { name: 'Turn camera on' })
  const fill = button => button.evaluate(el => getComputedStyle(el).background)
  for (const theme of ['light', 'dark']) {
    await page.evaluate(value => { document.body.dataset.loungeTheme = value }, theme)
    assert.notEqual(await fill(mic), await fill(camera))
    await update({ sharing: true })
    const share = dock.getByRole('button', { name: 'Stop sharing', pressed: true })
    await dock.getByText('Sharing your screen').waitFor()
    assert.notEqual(await fill(share), await fill(mic))
    const size = target => target.evaluate(el => [el.offsetWidth, el.offsetHeight, getComputedStyle(el).borderRadius])
    assert.deepEqual(await size(leave), await size(mic))
    assert.equal(await leave.getAttribute('data-tone'), 'danger')
    assert.ok(ratio(await foreground(leave), background(await pixels(leave))) >= 4.5)
    await checkCallTooltips(page, dock)
    const shadow = () => leave.evaluate(el => getComputedStyle(el).boxShadow)
    const resting = await shadow()
    if (process.env.SHIBA_CAPTURE_DIR) await dock.screenshot({ path: process.env.SHIBA_CAPTURE_DIR + '/call-' + theme + '.png' })
    await leave.hover()
    assert.notEqual(await shadow(), resting)
    await share.hover()
    assert.notEqual(await share.evaluate(el => getComputedStyle(el).filter), 'none')
    await page.mouse.move(0, 0)
    await update({ sharing: false })
  }
})

test('screening can move and resize under the floating camera up to the desktop edge', async t => {
  const load = await serveFixture(t, 'screening', fixture, '<main></main>', ['src/application/service/service.tsx'])
  const page = await load(t, chromium, { viewport: { width: 1787, height: 1025 }, reducedMotion: 'reduce' }, 12000)
  await page.locator('.camera-dock > .dock-base').waitFor()
  const frame = page.locator('.aqua-window')
  const right = async locator => {
    const box = await locator.boundingBox()
    return box.x + box.width
  }
  const stage = await right(page.locator('.preview-stage'))
  const edge = await right(page.locator('.sv-front'))
  assert.ok(await right(frame) <= stage && Math.abs(stage - edge) <= 1)
  async function drag(handle, dx, offset) {
    const box = await handle.boundingBox()
    const x = box.x + (offset ?? box.width / 2)
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y, { steps: 5 })
    await page.mouse.up()
  }
  for (const side of ['left', 'right']) {
    const before = await frame.boundingBox()
    const dx = side === 'left' ? 80 : -80
    await drag(frame, dx, side === 'left' ? 10 : before.width - 10)
    const after = await frame.boundingBox()
    assert.ok(Math.abs(after.width - before.width + 80) <= 1, side)
    assert.ok(Math.abs(after.x - before.x - (side === 'left' ? 80 : 0)) <= 1, side)
    await drag(frame, -dx, side === 'left' ? 10 : after.width - 10)
  }
  const move = frame.locator('.window-move')
  await drag(move, 500)
  assert.ok(Math.abs(await right(frame) - edge) <= 1)
  await drag(move, -500)
  const dock = page.locator('.camera-dock > .dock-base')
  const before = await frame.boundingBox()
  await drag(dock, -450)
  assert.ok(await right(dock) < await right(frame))
  assert.deepEqual(await frame.boundingBox(), before)
  await drag(frame.locator('[data-resize-handle=e]'), 500)
  assert.ok(Math.abs(await right(frame) - edge) <= 1)
})
