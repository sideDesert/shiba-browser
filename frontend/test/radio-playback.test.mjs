import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false, mode: 'civo', envDir: false,
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, ws: false, watch: null },
})
after(() => vite.close())
const { HardwareVolume } = await vite.ssrLoadModule('/src/shared/audio/use-sound.ts')
const { useRadioPlayback } = await vite.ssrLoadModule('/src/application/radio/use-radio-playback.ts')
const { useToastQueue } = await vite.ssrLoadModule('/src/components/ui/toast.ts')

function receiver(t, { guest = false, fetch = () => assert.fail('unexpected network request') } = {}) {
  t.mock.method(globalThis, 'fetch', fetch)
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 8000 })
  const document = new EventTarget()
  globalThis.window = Object.assign(new EventTarget(), { document, HTMLIFrameElement: class {}, setTimeout })
  const root = createRoot(Object.assign(new EventTarget(), { nodeType: 1, tagName: 'DIV', ownerDocument: document }))
  let audio, radio, messages
  globalThis.Audio = class {
    constructor() { audio = this }
    seeks = []
    plays = 0
    position = 0
    get currentTime() { return this.position }
    set currentTime(value) { this.seeking = true; this.position = value; this.seeks.push(value) }
    async play() { this.paused = false; this.plays++ }
    pause() { this.paused = true; if (this.onpause) this.onpause() }
    removeAttribute() { this.src = '' }
    load() { this.position = 0; this.seeking = false }
  }
  t.after(async () => {
    root.unmount()
    await new Promise(resolve => setImmediate(resolve))
    delete globalThis.Audio
    delete globalThis.window
  })
  function Listener() {
    messages = useToastQueue()
    radio = useRadioPlayback(0, 0, undefined, guest)
    return null
  }
  const master = value => flushSync(() => root.render(createElement(HardwareVolume, { value }, createElement(Listener))))
  const toggle = () => flushSync(() => radio.toggleSound())
  const tick = ms => flushSync(() => t.mock.timers.tick(ms))
  const ready = () => flushSync(() => {
    audio.seeking = false
    audio.ontimeupdate()
    audio.onplaying()
  })
  master(65)
  toggle()
  tick(600)
  if (audio) flushSync(() => audio.onloadedmetadata())
  return { audio, master, toggle, tick, ready, get state() { return radio }, get messages() { return messages } }
}

test('a slow radio seek may finish, a later rebuffer realigns and rollover stays on schedule', t => {
  const r = receiver(t)
  const { audio } = r
  const end = r.state.song.durationMs
  const first = audio.src
  assert.deepEqual(audio.seeks, [8.6])
  r.tick(700)
  r.ready()
  assert.equal(r.state.status, 'playing')
  assert.deepEqual(audio.seeks, [8.6])
  for (let count = 2; count <= 3; count++) {
    audio.position += 1
    r.tick(1000)
    flushSync(() => audio.onwaiting())
    assert.equal(r.state.status, 'loading')
    r.tick(900)
    r.ready()
    assert.equal(audio.seeks.length, count)
    assert.equal(audio.seeks.at(-1), Date.now() / 1000)
    r.tick(700)
    r.ready()
    assert.equal(audio.seeking, false)
  }
  r.tick(end - Date.now() - 1)
  assert.equal(audio.plays, 1)
  r.tick(1)
  assert.equal(audio.plays, 2)
  assert.notEqual(audio.src, first)
  assert.equal(r.state.elapsed, 0)
})

test('WebKit can signal playing before seek completion and then advance without another playing event', t => {
  const r = receiver(t)
  const { audio } = r
  flushSync(() => audio.onplaying())
  audio.seeking = false
  flushSync(() => audio.onwaiting())
  flushSync(() => audio.ontimeupdate())
  flushSync(() => audio.ontimeupdate())
  assert.equal(r.state.status, 'loading')
  audio.position += .25
  flushSync(() => audio.ontimeupdate())
  assert.equal(r.state.status, 'playing')
  assert.equal(audio.seeks.length, 1)
})

for (const muted of [false, true]) test('one tap resumes externally paused radio, muted=' + muted, t => {
  const r = receiver(t)
  const { audio } = r
  r.ready()
  if (muted) r.toggle()
  assert.equal(audio.muted, muted)
  flushSync(() => audio.pause())
  assert.equal(r.state.status, 'paused')
  r.tick(r.state.song.durationMs)
  assert.equal(audio.plays, 1)
  r.master(0)
  r.toggle()
  assert.equal(audio.plays, 2)
  assert.equal(audio.paused, false)
  assert.equal(audio.muted, false)
  assert.equal(r.state.muted, false)
  assert.equal(audio.volume, 0)
  r.master(40)
  assert.equal(audio.volume, .24)
  r.ready()
  assert.equal(r.state.status, 'playing')
})

test('guest Play and Tune offer sign-in without playing or navigating automatically', t => {
  const r = receiver(t, { guest: true })
  assert.equal(r.messages.length, 1)
  flushSync(() => r.state.play(1))
  assert.equal(r.state.tuned, 1)
  assert.equal(r.state.status, 'paused')
  assert.equal(r.audio, undefined)
  assert.equal(r.messages.length, 1)
  let destination
  window.location = { assign(url) { destination = new URL(url, 'https://shiba.example') } }
  r.messages[0].action.onAction()
  assert.equal(destination.pathname, '/auth/google')
  assert.equal(destination.searchParams.get('next'), '/?app=radio')
})

test('a late unauthorized response cannot interrupt a retuned radio', async t => {
  const probes = []
  const r = receiver(t, { fetch: (url, options) => {
    assert.ok(url.startsWith('/api/radio?file='))
    assert.equal(options.method, 'HEAD')
    const reply = Promise.withResolvers()
    probes.push({ signal: options.signal, reply })
    return reply.promise
  } })
  const { audio } = r
  r.toggle()
  flushSync(() => audio.onerror())
  assert.equal(r.state.status, 'error')
  r.toggle()
  assert.equal(audio.muted, false)
  assert.equal(probes[0].signal.aborted, true)
  probes[0].reply.resolve({ status: 401 })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(r.messages.length, 0)
  flushSync(() => audio.onerror())
  probes[1].reply.resolve({ status: 401 })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(r.messages[0].action.label, 'Sign in')
})
