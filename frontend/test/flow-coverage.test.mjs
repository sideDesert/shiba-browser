import { test } from 'node:test'
import assert from 'node:assert/strict'
import { coverage } from '../scripts/flow-coverage.mjs'

test('coverage separates blocked destinations, failed checks and unexercised controls', () => {
  const root = {
    profile: 'desktop',
    path: ['rooms'],
    reached: true,
    controls: ['Chat', 'Settings'],
    actions: [],
    errors: [],
  }
  const {
    profiles: { desktop },
  } = coverage([
    root,
    { ...root, path: ['rooms', 'chat'], actions: ['Chat'], errors: ['overflow'] },
    { ...root, path: ['rooms', 'settings'], reached: false, errors: ['timeout'] },
  ])
  assert.deepEqual(desktop.states, ['rooms', 'chat'])
  assert.deepEqual(
    desktop.transitions.map((t) => [t.reached, t.passed]),
    [
      [true, false],
      [false, false],
    ],
  )
  assert.deepEqual(desktop.controlsForReview, ['Settings'])
})
