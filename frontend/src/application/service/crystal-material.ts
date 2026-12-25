import { link } from './quartz-program'
import { depth, latticeSize, stride, width, type CrystalInterior, type Point } from './crystal-interior'
import grainVertex from './crystal-grain.vert?raw'
import grainFragment from './crystal-grain.frag?raw'
import fragment from './crystal-material.frag?raw'

export function crystalMaterial(canvas: HTMLCanvasElement, stone: HTMLImageElement, empty: HTMLImageElement) {
  const gl = canvas.getContext('webgl2', { antialias: false, depth: false })
  if (!gl) return null
  const program = link(gl, fragment)
  const grains = link(gl, grainFragment, grainVertex)
  const vertices = gl.createBuffer()
  const grainSize = gl.getUniformLocation(grains, 'size')
  const grainColor = gl.getUniformLocation(grains, 'amber')
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices)
  gl.enableVertexAttribArray(0)
  gl.enableVertexAttribArray(1)
  const step = 7
  const pitch = stride * step * Float32Array.BYTES_PER_ELEMENT
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, pitch, 0)
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, pitch, 6 * Float32Array.BYTES_PER_ELEMENT)
  gl.useProgram(program)
  const uniform = (name: string) => gl.getUniformLocation(program, name)
  const textures: WebGLTexture[] = []
  const texture = (name: string, target: number) => {
    const unit = textures.length
    const map = gl.createTexture()!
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
  return {
    draw(world: CrystalInterior, video: HTMLVideoElement, target: Point, strength: number, reduced: boolean) {
      const scale = Math.min(devicePixelRatio, 640 / Math.max(canvas.clientWidth, 1))
      const w = Math.round(canvas.clientWidth * scale),
        h = Math.round(canvas.clientHeight * scale)
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
        gl.viewport(0, 0, w, h)
      }
      gl.activeTexture(gl.TEXTURE1)
      gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, width, width, depth, gl.RG, gl.UNSIGNED_BYTE, world.volume)
      gl.generateMipmap(gl.TEXTURE_3D)
      gl.uniform3fv(joints, world.swimmer.displacement)
      gl.activeTexture(gl.TEXTURE2)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, latticeSize, latticeSize, gl.RED, gl.UNSIGNED_BYTE, world.lattice)
      const live = !reduced && video.readyState >= 2
      if (live && frame !== video.currentTime) {
        gl.activeTexture(gl.TEXTURE3)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video)
        frame = video.currentTime
      }
      gl.uniform1i(moving, live ? 1 : 0)
      gl.uniform2f(resolution, w, h)
      gl.uniform1f(time, world.time)
      gl.uniform1f(power, strength)
      gl.uniform2f(hit, target.x / 100, target.y / 100)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.useProgram(grains)
      gl.uniform1f(grainSize, Math.max(1.6, w * 0.007))
      gl.bufferData(gl.ARRAY_BUFFER, world.particles, gl.DYNAMIC_DRAW)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.drawArrays(gl.POINTS, 0, Math.floor(world.particles.length / stride / step))
      gl.disable(gl.BLEND)
      gl.useProgram(program)
    },
    dispose() {
      gl.useProgram(null)
      for (const texture of textures) gl.deleteTexture(texture)
      gl.deleteBuffer(vertices)
      gl.deleteProgram(grains)
      gl.deleteProgram(program)
    },
  }
}
