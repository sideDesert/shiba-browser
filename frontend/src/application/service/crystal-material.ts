import { link } from './quartz-program'
import { depth, latticeSize, stride, width, type CrystalInterior, type Point } from './crystal-interior'
import grainVertex from './crystal-grain.vert?raw'
import grainFragment from './crystal-grain.frag?raw'
import fragment from './crystal-material.frag?raw'

function bufferedDisplay(canvas: HTMLCanvasElement, lost: () => void, restored: () => void, signal?: AbortSignal) {
  if (typeof OffscreenCanvas !== 'function' || typeof ImageBitmapRenderingContext !== 'function') return null
  try {
    const target = new OffscreenCanvas(1, 1)
    if (typeof target.transferToImageBitmap !== 'function') return null
    const gl = target.getContext('webgl2', { antialias: false, depth: false, preserveDrawingBuffer: true })
    if (!gl || !gl.fenceSync || !gl.clientWaitSync) return null
    const display = canvas.getContext('bitmaprenderer')
    if (!display) return null
    let fence: WebGLSync | null = null
    let frame = 0
    const cancel = () => {
      if (frame) cancelAnimationFrame(frame)
      frame = 0
      if (fence) gl.deleteSync(fence)
      fence = null
    }
    const present = () => {
      frame = 0
      if (!fence) return
      const status = gl.clientWaitSync(fence, 0, 0)
      if (status === gl.TIMEOUT_EXPIRED) {
        frame = requestAnimationFrame(present)
        return
      }
      cancel()
      if (status === gl.WAIT_FAILED) return lost()
      let bitmap: ImageBitmap | undefined
      try {
        bitmap = target.transferToImageBitmap()
        if (canvas.width !== bitmap.width) canvas.width = bitmap.width
        if (canvas.height !== bitmap.height) canvas.height = bitmap.height
        display.transferFromImageBitmap(bitmap)
      } catch (error) {
        lost()
        console.warn('Quartz frame unavailable', error)
      } finally {
        if (bitmap) bitmap.close()
      }
    }
    target.addEventListener('webglcontextlost', event => {
      event.preventDefault()
      lost()
    }, { signal })
    target.addEventListener('webglcontextrestored', restored, { signal })
    return {
      target, gl, cancel,
      get pending() { return !!fence },
      submit() {
        fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
        if (!fence) return lost()
        gl.flush()
        frame = requestAnimationFrame(present)
      },
    }
  } catch {
    return null
  }
}

type Display = ReturnType<typeof bufferedDisplay>

export function crystalResources(canvas: HTMLCanvasElement, stone: string, shell: string, schedule: () => void, signal?: AbortSignal) {
  let display: Display | undefined
  let gpu: ReturnType<typeof crystalMaterial> = null
  let unavailable = false
  let loadFailed = false
  let decoding = false
  let suspended = false
  let idle: ReturnType<typeof setTimeout> | undefined
  const images: HTMLImageElement[] = []

  function clearImages() {
    decoding = false
    for (const image of images) {
      image.onload = image.onerror = null
      image.removeAttribute('src')
    }
    images.length = 0
  }
  function loadImages() {
    for (const src of [stone, shell]) {
      const image = new Image()
      images.push(image)
      if (typeof image.decode !== 'function') image.onload = schedule
      image.onerror = () => {
        loadFailed = true
        clearImages()
      }
      image.src = src
    }
    const first = images[0]
    if (typeof first.decode !== 'function') return
    decoding = true
    void Promise.all(images.map(image => image.decode())).then(() => {
      if (images[0] !== first) return
      decoding = false
      if (!suspended) schedule()
    }, () => {
      if (images[0] !== first) return
      loadFailed = true
      clearImages()
    })
  }
  function release() {
    if (display) display.cancel()
    clearTimeout(idle)
    idle = undefined
    clearImages()
    if (!gpu) return
    gpu.dispose()
    gpu = null
    if (display) display.target.width = 1
    canvas.width = 0
  }
  function lost() {
    unavailable = true
    release()
  }
  function restored() {
    unavailable = false
    schedule()
  }
  return {
    pause(paused: boolean) {
      suspended = paused
      if (paused && display) display.cancel()
      if (!paused) {
        loadFailed = false
        clearTimeout(idle)
        idle = undefined
      } else if (!gpu) clearImages()
      else if (idle === undefined) idle = setTimeout(release, 30_000)
    },
    release,
    lost,
    restored,
    renderer() {
      if (unavailable || loadFailed || suspended) return
      if (display && display.pending) {
        schedule()
        return
      }
      try {
        if (!gpu) {
          if (!images.length) {
            loadImages()
            return
          }
          if (decoding || !images.every(image => image.complete && image.naturalWidth)) return
          if (display === undefined) display = bufferedDisplay(canvas, lost, restored, signal)
          gpu = crystalMaterial(canvas, images[0], images[1], display)
          if (!gpu) {
            lost()
            return
          }
          schedule()
          return
        }
        const renderer = gpu.renderer()
        if (!renderer) schedule()
        else if (images.length) clearImages()
        return renderer
      } catch (error) {
        lost()
        console.warn('Quartz shader unavailable', error)
      }
    },
  }
}

export function crystalMaterial(canvas: HTMLCanvasElement, stone: HTMLImageElement, empty: HTMLImageElement, display: Display = null) {
  const gl = display ? display.gl : canvas.getContext('webgl2', { antialias: false, depth: false })
  if (!gl) return null
  const parallel = gl.getExtension('KHR_parallel_shader_compile')
  const programs: WebGLProgram[] = []
  const textures: WebGLTexture[] = []
  let vertices: WebGLBuffer | null = null
  let material: ReturnType<typeof configure> | undefined
  let disposed = false
  const dispose = () => {
    if (disposed) return
    disposed = true
    if (material) material.dispose()
    if (vertices) {
      gl.useProgram(null)
      for (const texture of textures) gl.deleteTexture(texture)
      gl.deleteBuffer(vertices)
    }
    for (const p of programs) gl.deleteProgram(p)
  }
  try {
    programs.push(link(gl, fragment))
    programs.push(link(gl, grainFragment, grainVertex))
  } catch (error) {
    dispose()
    throw error
  }
  return {
    renderer() {
      if (disposed) return
      if (material) return material
      try {
        if (parallel && programs.some(p => !gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR))) return
        for (const p of programs) {
          if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p) || 'Shader link failed')
        }
        vertices = gl.createBuffer()
        if (!vertices) throw Error('Quartz vertex buffer unavailable')
        material = configure(gl, canvas, stone, empty, programs[0], programs[1], vertices, textures, display)
        return material
      } catch (error) {
        dispose()
        throw error
      }
    },
    dispose,
  }
}

function configure(gl: WebGL2RenderingContext, canvas: HTMLCanvasElement, stone: HTMLImageElement,
  empty: HTMLImageElement, program: WebGLProgram, grains: WebGLProgram, vertices: WebGLBuffer, textures: WebGLTexture[], display: Display) {
  const surface = display ? display.target : canvas
  const grainSize = gl.getUniformLocation(grains, 'size')
  const grainColor = gl.getUniformLocation(grains, 'amber')
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices)
  gl.enableVertexAttribArray(0)
  gl.enableVertexAttribArray(1)
  const step = 7
  const pitch = 4 * Float32Array.BYTES_PER_ELEMENT
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, pitch, 0)
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, pitch, 3 * Float32Array.BYTES_PER_ELEMENT)
  gl.useProgram(program)
  const uniform = (name: string) => gl.getUniformLocation(program, name)
  gl.uniform1i(uniform('fieldDepth'), depth)
  const texture = (name: string, target: number) => {
    const unit = textures.length
    const map = gl.createTexture()
    if (!map) throw Error('Quartz texture unavailable')
    textures.push(map)
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(target, map)
    gl.uniform1i(uniform(name), unit)
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
      gl.texParameteri(target, axis, gl.CLAMP_TO_EDGE)
  }
  texture('mineral', gl.TEXTURE_2D)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, stone)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.generateMipmap(gl.TEXTURE_2D)
  texture('suspension', gl.TEXTURE_3D)
  gl.texStorage3D(gl.TEXTURE_3D, 3, gl.RG8, width, width, depth)
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAX_LEVEL, 2)
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  texture('lattice', gl.TEXTURE_2D)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, latticeSize, latticeSize)
  texture('creature', gl.TEXTURE_2D)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)

  texture('shell', gl.TEXTURE_2D)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, empty)
  const joints = uniform('joints[0]')
  const styles = getComputedStyle(canvas)
  for (const [name, role] of Object.entries({
    amber: '--screen-peak',
    ivory: '--palette-linen',
    plum: '--palette-lavender',
  })) {
    const rgb = parseInt(styles.getPropertyValue(role).trim().slice(1), 16)
    const color = [(rgb >> 16) / 255, ((rgb >> 8) & 255) / 255, (rgb & 255) / 255]
    gl.uniform3fv(uniform(name), color)
    if (name === 'amber') {
      gl.useProgram(grains)
      gl.uniform3fv(grainColor, color)
      gl.useProgram(program)
    }
  }
  const time = uniform('time'),
    hit = uniform('hit'),
    resolution = uniform('resolution')
  const power = uniform('power'),
    moving = uniform('moving')
  let frame = -1
  let decoded = 0
  let stopWatching: (() => void) | undefined
  let revision = -1
  let visible: Float32Array | undefined
  return {
    draw(world: CrystalInterior, video: HTMLVideoElement, target: Point, strength: number, reduced: boolean) {
      const scale = Math.min(devicePixelRatio, 640 / Math.max(canvas.clientWidth, 1))
      const w = Math.round(canvas.clientWidth * scale),
        h = Math.round(canvas.clientHeight * scale)
      if (!w || !h) return
      if (surface.width !== w || surface.height !== h) {
        surface.width = w
        surface.height = h
        gl.viewport(0, 0, w, h)
      }
      gl.activeTexture(gl.TEXTURE1)
      gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, width, width, depth, gl.RG, gl.UNSIGNED_BYTE, world.volume)
      gl.generateMipmap(gl.TEXTURE_3D)
      gl.uniform3fv(joints, world.swimmer.displacement)
      if (revision !== world.latticeRevision) {
        gl.activeTexture(gl.TEXTURE2)
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, latticeSize, latticeSize, gl.RED, gl.UNSIGNED_BYTE, world.lattice)
        revision = world.latticeRevision
      }
      const live = !reduced && video.readyState >= 2
      const trackFrames = typeof video.requestVideoFrameCallback === 'function'
      const next = trackFrames ? decoded : video.currentTime
      if (live && frame !== next) {
        gl.activeTexture(gl.TEXTURE3)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video)
        frame = next
        if (trackFrames && !stopWatching) {
          const callback = video.requestVideoFrameCallback(() => {
            decoded++
            stopWatching = undefined
          })
          stopWatching = () => video.cancelVideoFrameCallback(callback)
        }
      }
      gl.uniform1i(moving, live ? 1 : 0)
      gl.uniform2f(resolution, w, h)
      gl.uniform1f(time, world.time)
      gl.uniform1f(power, strength)
      gl.uniform2f(hit, target.x / 100, target.y / 100)
      gl.drawArrays(gl.TRIANGLE_FAN, 0, 6)
      gl.useProgram(grains)
      gl.uniform1f(grainSize, Math.max(1.6, w * 0.007))
      const particles = world.particles
      visible ??= new Float32Array(4 * Math.floor(particles.length / stride / step))
      for (let i = 0, j = 0; i < visible.length; i += 4, j += stride * step) {
        visible[i] = particles[j]
        visible[i + 1] = particles[j + 1]
        visible[i + 2] = particles[j + 2]
        visible[i + 3] = particles[j + 6]
      }
      gl.bufferData(gl.ARRAY_BUFFER, visible, gl.DYNAMIC_DRAW)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.drawArrays(gl.POINTS, 0, visible.length / 4)
      gl.disable(gl.BLEND)
      gl.useProgram(program)
      if (display) display.submit()
    },
    dispose() {
      if (stopWatching) stopWatching()
    },
  }
}
