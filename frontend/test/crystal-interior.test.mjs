import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CrystalInterior, latticeSize, stride } from '../src/application/service/crystal-interior.ts'

test('a strike changes the flow, leaves a local imprint and survives a reload', () => {
  const storage = new Map()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
    },
  })
  try {
    const world = new CrystalInterior()
    const idle = new CrystalInterior()
    idle.particles.set(world.particles)
    world.strike({ x: 75, y: 50 }, 1)
    const mark = world.lattice.slice()
    assert.ok(mark[(latticeSize * latticeSize) / 2 + latticeSize * 0.75] > 0)
    assert.equal(mark[0], 0)
    for (let i = 0; i < 90; i++) {
      world.step(1 / 30)
      idle.step(1 / 30)
    }
    assert.notDeepEqual(world.volume, idle.volume)
    assert.deepEqual(world.lattice, mark)
    world.save()
    const restored = new CrystalInterior()
    assert.deepEqual(restored.lattice, mark)
    assert.deepEqual(restored.particles, world.particles)
    assert.deepEqual(restored.swimmer.state, world.swimmer.state)
    assert.ok(Math.abs(restored.time - world.time) < 0.001)
    restored.step(1 / 30)
    assert.notDeepEqual(restored.particles, world.particles)
  } finally {
    delete globalThis.localStorage
  }
})

test('continuous zaps keep grains bounded and a stationary frame preserves their state', () => {
  const world = new CrystalInterior()
  for (let i = 0; i < 240; i++) {
    world.strike({ x: i % 101, y: 50 }, 0.12)
    world.step(1 / 15)
  }
  const state = world.particles.slice()
  world.step(0)
  assert.deepEqual(world.particles, state)
  for (let i = 0; i < state.length; i += stride) {
    for (const k of [0, 1, 2, 6]) assert.ok(state[i + k] >= 0 && state[i + k] <= 1)
  }
})

test('the head recoils, the tail follows, and the moving body disturbs nearby particles', () => {
  const world = new CrystalInterior()
  const idle = new CrystalInterior()
  idle.particles.set(world.particles)
  world.swimmer.recoil(0.5, 0, 1)
  world.step(1 / 30)
  idle.step(1 / 30)
  assert.ok(world.swimmer.displacement[0] < 0)
  assert.notDeepEqual(world.particles, idle.particles)
  for (let i = 0; i < 14; i++) {
    world.step(1 / 30)
    idle.step(1 / 30)
  }
  assert.notEqual(world.swimmer.displacement[6], idle.swimmer.displacement[6])
  const pose = world.swimmer.state.slice()
  world.step(0)
  assert.deepEqual(world.swimmer.state, pose)
})
