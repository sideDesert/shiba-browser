import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { CrystalInterior, eye, stride } from '../src/application/service/crystal-interior.ts'

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === './quartz-program' || specifier === './crystal-interior') return next(specifier + '.ts', context)
    return next(specifier, context)
  },
  load(url, context, next) {
    if (!url.endsWith('?raw')) return next(url, context)
    const shader = readFileSync(new URL(url), 'utf8')
    return { format: 'module', source: 'export default ' + JSON.stringify(shader), shortCircuit: true }
  },
})
const { crystalMaterial, crystalResources } = await import('../src/application/service/crystal-material.ts')
hooks.deregister()

function graphics(t, overrides = {}) {
  globalThis.devicePixelRatio = 1
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => '#ffffff' })
  t.after(() => {
    delete globalThis.devicePixelRatio
    delete globalThis.getComputedStyle
  })
  const gl = new Proxy({
    createProgram: t.mock.fn(() => Symbol()),
    createShader: t.mock.fn(() => Symbol()),
    createBuffer: t.mock.fn(() => Symbol()),
    createTexture: t.mock.fn(() => Symbol()),
    getProgramParameter: () => true,
    ...overrides,
  }, {
    get(target, name) {
      if (name === name.toUpperCase()) return name
      return target[name] ??= t.mock.fn()
    },
  })
  const canvas = { clientWidth: 100, clientHeight: 150, getContext: () => gl }
  return { gl, canvas }
}

function surface(t, overrides) {
  const { gl, canvas } = graphics(t, overrides)
  return { gl, gpu: crystalMaterial(canvas, {}, {}) }
}

test('compact grains retain the position, charge and drawing order of every seventh particle', t => {
  const { gl, gpu } = surface(t)
  const world = new CrystalInterior()
  const data = world.particles
  for (let i = 0; i < data.length; i++) data[i] = i / data.length
  gpu.renderer().draw(world, { readyState: 0 }, eye, 0, false)
  const count = Math.floor(data.length / stride / 7)
  const points = gl.drawArrays.mock.calls.find(call => call.arguments[0] === gl.POINTS)
  assert.deepEqual(points.arguments, [gl.POINTS, 0, count])
  assert.deepEqual(gl.vertexAttribPointer.mock.calls.map(call => call.arguments), [
    [0, 3, gl.FLOAT, false, 16, 0],
    [1, 1, gl.FLOAT, false, 16, 12],
  ])
  const packed = gl.bufferData.mock.calls[0].arguments[1]
  assert.equal(packed.length, count * 4)
  for (let i = 0; i < count; i++) {
    const start = i * 7 * stride
    assert.deepEqual([...packed.subarray(i * 4, i * 4 + 4)], [0, 1, 2, 6].map(channel => data[start + channel]))
  }
  gpu.dispose()
})

test('the lattice uploads once initially and once after each strike, skipping unchanged frames', t => {
  const uploads = []
  const { gpu } = surface(t, { texSubImage2D: (...args) => uploads.push(args.at(-1).slice()) })
  const world = new CrystalInterior()
  world.lattice.fill(0)
  const renderer = gpu.renderer()
  for (let i = 0; i < 3; i++) {
    if (i) world.strike(eye, 1)
    renderer.draw(world, { readyState: 0 }, eye, 1, false)
    world.step(1 / 30)
    renderer.draw(world, { readyState: 0 }, eye, 0, false)
    assert.equal(uploads.length, i + 1)
    assert.deepEqual(uploads[i], world.lattice)
    if (i) assert.notDeepEqual(uploads[i], uploads[i - 1])
  }
  gpu.dispose()
})

test('parallel linking waits for both programs before checking link status', t => {
  const ready = new Set()
  const checked = []
  const { gl, gpu } = surface(t, {
    getExtension: () => ({ COMPLETION_STATUS_KHR: 'ready' }),
    getProgramParameter(program, key) {
      if (key === 'ready') return ready.has(program)
      assert.equal(ready.size, 2)
      assert.equal(key, gl.LINK_STATUS)
      checked.push(program)
      return true
    },
  })
  const programs = gl.linkProgram.mock.calls.map(call => call.arguments[0])
  assert.equal(programs.length, 2)
  for (const program of programs) {
    assert.equal(gpu.renderer(), undefined)
    ready.add(program)
  }
  const renderer = gpu.renderer()
  assert.ok(renderer)
  assert.equal(gpu.renderer(), renderer)
  assert.deepEqual(checked, programs)
  gpu.dispose()
  assert.deepEqual(gl.deleteProgram.mock.calls.map(call => call.arguments[0]), programs)
})

test('video uploads follow decoded frames and disposal cancels the outstanding callback', t => {
  const { gl, gpu } = surface(t)
  const world = new CrystalInterior()
  const renderer = gpu.renderer()
  const frames = []
  const video = {
    readyState: 2,
    requestVideoFrameCallback: callback => frames.push(callback),
    cancelVideoFrameCallback: t.mock.fn(),
  }
  const draw = () => renderer.draw(world, video, eye, 0, false)
  const uploads = () => gl.texImage2D.mock.calls.filter(call => call.arguments.at(-1) === video).length
  draw()
  draw()
  assert.equal(uploads(), 1)
  frames[0]()
  draw()
  assert.equal(uploads(), 2)
  assert.equal(frames.length, 2)
  gpu.dispose()
  assert.deepEqual(video.cancelVideoFrameCallback.mock.calls.map(call => call.arguments), [[2]])
})

function released(gl, resource) {
  const created = gl['create' + resource].mock.calls.map(call => call.result).filter(Boolean)
  const deleted = gl['delete' + resource].mock.calls.map(call => call.arguments[0])
  assert.equal(deleted.length, created.length)
  assert.deepEqual(new Set(deleted), new Set(created))
}

test('a shader failure in the second program frees its shaders and both programs', t => {
  let attached = 0
  const { gl, canvas } = graphics(t, {
    attachShader() {
      if (++attached === 4) throw Error('Attachment failed')
    },
  })
  assert.throws(() => crystalMaterial(canvas, {}, {}), { message: 'Attachment failed' })
  released(gl, 'Shader')
  released(gl, 'Program')
})

test('failed links and mid-upload failures release partial allocations exactly once', t => {
  const { gl, gpu } = surface(t, {
    texStorage2D() { throw Error('Upload failed') },
  })
  assert.throws(() => gpu.renderer(), { message: 'Upload failed' })
  gpu.dispose()
  assert.equal(gpu.renderer(), undefined)
  assert.equal(gl.createTexture.mock.callCount(), 3)
  for (const resource of ['Texture', 'Buffer', 'Program', 'Shader']) released(gl, resource)
  const failure = surface(t, { getProgramParameter: () => false })
  assert.throws(() => failure.gpu.renderer(), { message: 'Shader link failed' })
  assert.equal(failure.gl.createBuffer.mock.callCount(), 0)
  released(failure.gl, 'Program')
})

function resources(t, overrides) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { gl, canvas } = graphics(t, overrides)
  const images = []
  globalThis.Image = class {
    complete = true
    naturalWidth = 1254
    constructor() { images.push(this) }
    removeAttribute(key) { delete this[key] }
  }
  t.after(() => { delete globalThis.Image })
  const schedule = t.mock.fn()
  const owner = crystalResources(canvas, 'stone', 'shell', schedule)
  const ready = () => {
    assert.equal(owner.renderer(), undefined)
    assert.deepEqual(images.slice(-2).map(image => image.src), ['stone', 'shell'])
    assert.equal(owner.renderer(), undefined)
    const renderer = owner.renderer()
    assert.ok(renderer)
    assert.ok(images.every(image => !image.onload && !image.onerror && !image.src))
    return renderer
  }
  return { gl, canvas, images, owner, ready, schedule }
}

test('static and briefly suspended crystals retain resources, prolonged suspension resets live uploads', t => {
  const { gl, canvas, images, owner, ready } = resources(t)
  const world = new CrystalInterior()
  world.strike(eye, 1)
  const video = {
    readyState: 2,
    requestVideoFrameCallback: t.mock.fn(() => 123),
    cancelVideoFrameCallback: t.mock.fn(),
  }
  const renderer = ready()
  renderer.draw(world, video, eye, 1, true)
  t.mock.timers.tick(60_000)
  assert.equal(owner.renderer(), renderer)
  assert.equal(video.requestVideoFrameCallback.mock.callCount(), 0)
  renderer.draw(world, video, eye, 1, false)
  owner.pause(true)
  t.mock.timers.tick(29_999)
  owner.pause(false)
  t.mock.timers.tick(60_000)
  assert.equal(owner.renderer(), renderer)
  assert.equal(gl.deleteTexture.mock.callCount(), 0)
  owner.pause(true)
  t.mock.timers.tick(25_000)
  owner.pause(true)
  t.mock.timers.tick(5000)
  assert.equal(owner.renderer(), undefined)
  assert.equal(images.length, 2)
  assert.equal(canvas.width, 0)
  assert.equal(gl.deleteTexture.mock.callCount(), 5)
  assert.deepEqual(video.cancelVideoFrameCallback.mock.calls.map(call => call.arguments), [[123]])
  owner.pause(false)
  const fresh = ready()
  assert.notEqual(fresh, renderer)
  fresh.draw(world, video, eye, 0, false)
  assert.equal(canvas.width, canvas.clientWidth)
  assert.equal(images.length, 4)
  assert.equal(gl.texSubImage2D.mock.callCount(), 2)
  assert.equal(gl.texImage2D.mock.calls.filter(call => call.arguments.at(-1) === video).length, 2)
  owner.release()
  owner.release()
  for (const resource of ['Texture', 'Buffer', 'Program', 'Shader']) released(gl, resource)
})

test('suspending during image load or parallel linking frees pending work, restoration waits for visibility', t => {
  let compiled = false
  const { gl, owner, images, ready, schedule } = resources(t, {
    getExtension: () => ({ COMPLETION_STATUS_KHR: 'ready' }),
    getProgramParameter: () => compiled,
  })
  owner.renderer()
  owner.pause(true)
  t.mock.timers.tick(30_000)
  assert.ok(images.every(image => !image.onload && !image.src))
  assert.equal(gl.createProgram.mock.callCount(), 0)
  owner.pause(false)
  owner.renderer()
  owner.renderer()
  assert.equal(owner.renderer(), undefined)
  assert.equal(gl.createProgram.mock.callCount(), 2)
  assert.equal(gl.createBuffer.mock.callCount(), 0)
  owner.pause(true)
  owner.lost()
  released(gl, 'Program')
  assert.ok(images.every(image => !image.onload && !image.src))
  owner.pause(false)
  assert.equal(owner.renderer(), undefined)
  assert.equal(images.length, 4)
  owner.pause(true)
  const before = schedule.mock.callCount()
  owner.restored()
  assert.equal(schedule.mock.callCount(), before + 1)
  assert.equal(owner.renderer(), undefined)
  assert.equal(images.length, 4)
  owner.pause(false)
  compiled = true
  const renderer = ready()
  t.mock.timers.tick(30_000)
  assert.equal(owner.renderer(), renderer)
  owner.release()
  released(gl, 'Program')
})

test('transient image failure waits for resume before retrying the pair', t => {
  const { gl, images, owner, ready } = resources(t)
  owner.renderer()
  images[1].onerror()
  assert.ok(images.every(image => !image.onload && !image.onerror && !image.src))
  assert.equal(owner.renderer(), undefined)
  assert.equal(images.length, 2)
  assert.equal(gl.createProgram.mock.callCount(), 0)
  owner.pause(true)
  owner.pause(false)
  ready()
  assert.equal(images.length, 4)
  owner.release()
})

test('the shader samples all twelve layers, including between strikes', t => {
  const { gl, gpu } = surface(t, { getUniformLocation: (_, name) => name })
  const renderer = gpu.renderer()
  const world = new CrystalInterior()
  for (const power of [0, 1, 0]) renderer.draw(world, { readyState: 0 }, eye, power, false)
  assert.deepEqual(gl.uniform1i.mock.calls.filter(call => call.arguments[0] === 'fieldDepth').map(call => call.arguments[1]), [12])
  assert.deepEqual(gl.uniform1f.mock.calls.filter(call => call.arguments[0] === 'power').map(call => call.arguments[1]), [0, 1, 0])
  gpu.dispose()
})

test('only the current pair of decoded images can schedule shader setup', async t => {
  const { gl, owner, images, schedule } = resources(t)
  const decodes = []
  globalThis.Image.prototype.decode = () => {
    const gate = Promise.withResolvers()
    decodes.push(gate)
    return gate.promise
  }
  owner.renderer()
  assert.equal(decodes.length, 2)
  owner.pause(true)
  assert.ok(images.every(image => !image.src))
  owner.pause(false)
  owner.renderer()
  assert.equal(decodes.length, 4)
  decodes[0].resolve()
  decodes[1].reject(new Error('Cancelled'))
  decodes[2].resolve()
  await Promise.allSettled(decodes.slice(0, 3).map(gate => gate.promise))
  assert.equal(schedule.mock.callCount(), 0)
  owner.renderer()
  assert.equal(gl.createProgram.mock.callCount(), 0)
  decodes[3].resolve()
  await Promise.all(decodes.slice(2).map(gate => gate.promise))
  assert.equal(schedule.mock.callCount(), 1)
  owner.renderer()
  assert.equal(gl.createProgram.mock.callCount(), 2)
  assert.ok(owner.renderer())
  owner.release()
})

function buffered(t, supported = true) {
  const callbacks = new Map()
  let sequence = 0
  let target
  const state = resources(t, {
    fenceSync: t.mock.fn(() => Symbol()),
    clientWaitSync: t.mock.fn(() => 'TIMEOUT_EXPIRED'),
  })
  const { gl, canvas } = state
  globalThis.requestAnimationFrame = run => {
    callbacks.set(++sequence, run)
    return sequence
  }
  globalThis.cancelAnimationFrame = id => callbacks.delete(id)
  globalThis.ImageBitmapRenderingContext = class {
    transferFromImageBitmap = t.mock.fn()
  }
  const display = new ImageBitmapRenderingContext()
  canvas.getContext = type => type === 'bitmaprenderer' ? supported && display : gl
  globalThis.OffscreenCanvas = class extends EventTarget {
    constructor(width, height) {
      super()
      this.width = width
      this.height = height
      target = this
    }
    getContext(type) {
      assert.equal(type, 'webgl2')
      return gl
    }
    transferToImageBitmap() {
      return { width: this.width, height: this.height, close: t.mock.fn() }
    }
  }
  t.after(() => {
    delete globalThis.OffscreenCanvas
    delete globalThis.ImageBitmapRenderingContext
    delete globalThis.requestAnimationFrame
    delete globalThis.cancelAnimationFrame
  })
  const present = result => {
    assert.equal(callbacks.size, 1)
    const [id, run] = callbacks.entries().next().value
    callbacks.delete(id)
    gl.clientWaitSync.mock.mockImplementationOnce(() => result)
    run()
  }
  const world = new CrystalInterior()
  const draw = renderer => renderer.draw(world, { readyState: 0 }, eye, 0, true)
  return { ...state, callbacks, display, present, draw, target: () => target }
}

test('one nonblocking fence presents a final static frame, with no repeated draw or bitmap retention', t => {
  const { owner, gl, canvas, display, callbacks, ready, draw, present } = buffered(t)
  const renderer = ready()
  draw(renderer)
  assert.equal(gl.flush.mock.callCount(), 1)
  assert.equal(gl.fenceSync.mock.callCount(), 1)
  assert.equal(gl.clientWaitSync.mock.callCount(), 0)
  assert.equal(owner.renderer(), undefined)
  present(gl.TIMEOUT_EXPIRED)
  assert.equal(owner.renderer(), undefined)
  assert.equal(display.transferFromImageBitmap.mock.callCount(), 0)
  assert.equal(gl.drawArrays.mock.callCount(), 2)
  present(gl.CONDITION_SATISFIED)
  assert.equal(callbacks.size, 0)
  const fence = gl.fenceSync.mock.calls[0].result
  for (const call of gl.clientWaitSync.mock.calls) assert.deepEqual(call.arguments, [fence, 0, 0])
  assert.deepEqual(gl.deleteSync.mock.calls.map(call => call.arguments), [[fence]])
  const bitmap = display.transferFromImageBitmap.mock.calls[0].arguments[0]
  assert.equal(bitmap.close.mock.callCount(), 1)
  assert.equal(canvas.width, canvas.clientWidth)
  assert.equal(canvas.height, canvas.clientHeight)
  assert.equal(owner.renderer(), renderer)
  owner.release()
})

test('pause, context loss and disposal cancel in-flight crystal frames and resume at current dimensions', t => {
  const { owner, canvas, display, callbacks, ready, draw, target, present, gl } = buffered(t)
  const renderer = ready()
  draw(renderer)
  owner.pause(true)
  assert.equal(callbacks.size, 0)
  assert.equal(owner.renderer(), undefined)
  owner.pause(false)
  canvas.clientWidth = 140
  draw(owner.renderer())
  present(gl.ALREADY_SIGNALED)
  assert.equal(display.transferFromImageBitmap.mock.callCount(), 1)
  assert.equal(canvas.width, 140)
  draw(renderer)
  const loss = new Event('webglcontextlost', { cancelable: true })
  target().dispatchEvent(loss)
  assert.ok(loss.defaultPrevented)
  assert.equal(callbacks.size, 0)
  assert.equal(owner.renderer(), undefined)
  target().dispatchEvent(new Event('webglcontextrestored'))
  draw(ready())
  owner.release()
  assert.equal(callbacks.size, 0)
  assert.equal(display.transferFromImageBitmap.mock.callCount(), 1)
  assert.equal(gl.deleteSync.mock.callCount(), 4)
  released(gl, 'Texture')
})

test('a failed fence never transfers incomplete pixels', t => {
  const { owner, gl, display, callbacks, ready, draw, present } = buffered(t)
  draw(ready())
  present(gl.WAIT_FAILED)
  assert.equal(display.transferFromImageBitmap.mock.callCount(), 0)
  assert.equal(callbacks.size, 0)
  assert.equal(owner.renderer(), undefined)
  released(gl, 'Texture')
})

test('without a bitmap renderer the original WebGL canvas presents directly', t => {
  const { owner, gl, canvas, ready, draw, callbacks } = buffered(t, false)
  draw(ready())
  assert.equal(gl.drawArrays.mock.callCount(), 2)
  assert.equal(canvas.width, canvas.clientWidth)
  assert.equal(gl.fenceSync.mock.callCount(), 0)
  assert.equal(callbacks.size, 0)
  owner.release()
})

test('the raymarch covers the entire crystal clip with extra texels above the crown', t => {
  const { gl, gpu } = surface(t)
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
  const polygon = css.split('@utility crystal-shot')[1].split('polygon(')[1].split(')')[0]
  const points = polygon.split(',').map(pair => pair.trim().split(' ').map(percent => parseFloat(percent) / 100))
  const vertex = gl.shaderSource.mock.calls.map(call => call.arguments[1]).find(source => source.includes('gl_VertexID'))
  const crown = vertex.split('const vec2 crown[6] = vec2[6](')[1].split(');')[0]
  const geometry = crown.split('vec2(').slice(1).map(pair => pair.split(')')[0].split(',').map(Number))
  assert.deepEqual(geometry, points)
  assert.ok(vertex.includes('p.y < 1.) p.y -= 4. / resolution.y'))
  gpu.renderer().draw(new CrystalInterior(), { readyState: 0 }, eye, 0, false)
  assert.deepEqual(gl.drawArrays.mock.calls[0].arguments, [gl.TRIANGLE_FAN, 0, points.length])
  gpu.dispose()
})
