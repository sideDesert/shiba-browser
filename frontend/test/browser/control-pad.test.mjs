import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium, webkit, devices } from 'playwright-core'
import { serveFixture } from './fixture.mjs'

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
