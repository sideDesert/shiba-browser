import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const source = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8')

for (const state of ['focused', 'background', 'blocked', 'closed']) test('notification display and routing: ' + state, async () => {
  const focused = state === 'focused'
  const open = state !== 'closed'
  const listeners = {}
  const messages = []
  let opened, shown, closed, broughtForward
  const client = { url: 'https://shiba.example/', focused, focus() { broughtForward = true }, postMessage(data, ports) {
    messages.push(data)
    if (ports) ports[0].postMessage(state !== 'blocked')
  } }
  const self = {
    addEventListener(name, fn) { listeners[name] = fn },
    registration: { showNotification(title, options) { shown = { title, ...options } } },
    clients: { matchAll: async () => open ? [client] : [], openWindow(path) { opened = path } },
  }
  runInNewContext(source, { self, URL, MessageChannel, setTimeout, clearTimeout })
  function dispatch(name, fields) {
    let pending
    listeners[name]({ ...fields, waitUntil(promise) { pending = promise } })
    return pending
  }
  const item = { kind: 'direct', id: 'message', target: 'friend' }
  await dispatch('push', { data: { json: () => item } })
  assert.equal(shown.title, 'Shiba')
  assert.equal(shown.body, 'New direct message')
  assert.equal(shown.silent, open && state !== 'blocked')
  assert.equal(shown.tag, item.id)
  await dispatch('notificationclick', { notification: { ...shown, close() { closed = true } } })
  assert.ok(closed)
  if (open) {
    assert.ok(broughtForward)
    assert.equal(messages[0].type, 'shiba-push')
    assert.equal(messages[1].type, 'shiba-open')
    assert.equal(messages[1].target, item.target)
  } else assert.equal(opened, '/#notice=direct%3Afriend')
})
