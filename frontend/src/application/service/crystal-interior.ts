export type Point = { x: number; y: number }
export const eye = { x: 41, y: 68 }
export const width = 64
export const depth = 12
export const latticeSize = 128
const key = 'shiba.resonant-stone.v1'
export const stride = 7
const count = 3800

export class CrystalInterior {
  readonly swimmer = new Swimmer()
  readonly lattice = new Uint8Array(latticeSize ** 2)
  readonly particles = new Float32Array(count * stride)
  readonly volume = new Uint8Array(width * width * depth * 2)
  private readonly density = new Float32Array(this.volume.length)
  private dirty = false
  private savedAt = -1
  latticeRevision = 0
  time = 0

  constructor() {
    for (let i = 0; i < this.particles.length; i += stride) {
      this.particles[i] = Math.random()
      this.particles[i + 1] = Math.random()
      this.particles[i + 2] = Math.random()
    }
    try {
      const saved = localStorage.getItem(key)
      if (!saved) return
      const bytes = Uint8Array.from(atob(saved), (c) => c.charCodeAt(0))
      const legacyLength = this.lattice.length + this.particles.byteLength + 4
      if (bytes.length !== legacyLength && bytes.length !== legacyLength + this.swimmer.state.byteLength) return
      const state = new Float32Array(bytes.buffer, this.lattice.length)
      if (!state.every(Number.isFinite) || state[0] < 0) return
      for (let i = 1; i <= this.particles.length; i++) {
        const channel = (i - 1) % stride
        if (state[i] > 1 || state[i] < (channel >= 3 && channel <= 5 ? -1 : 0)) return
      }
      const swimmer = state.subarray(1 + this.particles.length)
      if (swimmer.some((value) => Math.abs(value) > 2)) return
      this.lattice.set(bytes.subarray(0, this.lattice.length))
      this.particles.set(state.subarray(1, 1 + this.particles.length))
      this.swimmer.state.set(swimmer)
      this.time = state[0]
    } catch {
    }
  }

  save() {
    if (!this.dirty || this.savedAt === this.time) return
    const bytes = new Uint8Array(this.lattice.length + this.particles.byteLength + 4 + this.swimmer.state.byteLength)
    bytes.set(this.lattice)
    const state = new Float32Array(bytes.buffer, this.lattice.length)
    state[0] = this.time
    state.set(this.particles, 1)
    state.set(this.swimmer.state, 1 + this.particles.length)
    let data = ''
    for (let i = 0; i < bytes.length; i += 8192) data += String.fromCharCode(...bytes.subarray(i, i + 8192))
    try {
      localStorage.setItem(key, btoa(data))
      this.savedAt = this.time
    } catch {
    }
  }

  strike(point: Point, force: number) {
    this.dirty = true
    this.savedAt = -1
    this.latticeRevision++
    const x = point.x / 100,
      y = point.y / 100
    const originX = eye.x / 100 + this.swimmer.displacement[0]
    const originY = eye.y / 100 + this.swimmer.displacement[1]
    this.swimmer.recoil(x - originX, y - originY, force)
    const cx = x * latticeSize,
      cy = y * latticeSize
    for (let j = Math.max(0, Math.floor(cy - 18)); j < Math.min(latticeSize, cy + 18); j++) {
      for (let i = Math.max(0, Math.floor(cx - 18)); i < Math.min(latticeSize, cx + 18); i++) {
        const offset = i + j * latticeSize
        const dx = i - cx,
          dy = j - cy
        const dose = Math.exp(-(dx * dx + dy * dy) / 80) * force
        this.lattice[offset] += Math.round((255 - this.lattice[offset]) * dose * 0.7)
      }
    }

    const p = this.particles
    for (let i = 0; i < p.length; i += stride) {
      const z = p[i + 2]
      const dx = p[i] - (x + (originX - x) * z)
      const dy = p[i + 1] - (y + (originY - y) * z)
      const impulse = force * Math.exp(-45 * (dx * dx + dy * dy))
      p[i + 3] = limit(p[i + 3] + (dx * 3 - dy * 1.8) * impulse, 1)
      p[i + 4] = limit(p[i + 4] + (dy * 3 + dx * 1.8) * impulse, 1)
      p[i + 5] = limit(p[i + 5] + (0.45 - z) * impulse, 1)
      p[i + 6] += (1 - p[i + 6]) * impulse * 0.95
    }
  }

  step(dt: number) {
    this.time += dt
    const p = this.particles,
      grid = this.density
    grid.fill(0)
    const xy = Math.cos(0.31 * this.time)
    const yz = Math.sin(0.24 * this.time)
    const zx = Math.cos(0.19 * this.time)
    const drag = Math.exp(-2.2 * dt)
    for (let i = 0; i < p.length; i += stride) {
      const x = p[i],
        y = p[i + 1],
        z = p[i + 2]
      const a = Math.PI * x, b = Math.PI * y, c = Math.PI * z
      const fx = Math.cos(a), fy = Math.cos(b), fz = Math.cos(c)
      const speed = 0.048 + 0.024 * p[i + 6]
      const cell = 1 + Math.floor(x * (latticeSize - 3)) + (1 + Math.floor(y * (latticeSize - 3))) * latticeSize
      const curlX = (this.lattice[cell + latticeSize] - this.lattice[cell - latticeSize]) / 650
      const curlY = (this.lattice[cell - 1] - this.lattice[cell + 1]) / 650
      p[i] += dt * (speed * Math.sin(a) * (xy * fy - zx * fz) + p[i + 3] + curlX)
      p[i + 1] += dt * (speed * Math.sin(b) * (yz * fz - xy * fx) + p[i + 4] + curlY)
      p[i + 2] += dt * (speed * Math.sin(c) * (zx * fx - yz * fy) + p[i + 5])
      if (dt > 0) this.swimmer.couple(p, i, dt, x, y, z)
      for (let axis = i; axis < i + 3; axis++) {
        p[axis + 3] *= drag
        if (p[axis] < 0 || p[axis] > 1) {
          p[axis] = p[axis] < 0 ? -p[axis] : 2 - p[axis]
          p[axis + 3] *= -0.65
        }
      }

      const u = p[i] * (width - 1),
        v = p[i + 1] * (width - 1),
        w = p[i + 2] * (depth - 1)
      const ix = Math.floor(u), iy = Math.floor(v), iz = Math.floor(w)
      for (let n = 0; n < 8; n++) {
        const dx = n & 1, dy = (n >> 1) & 1, dz = n >> 2
        const weight = (dx ? u - ix : 1 - u + ix) * (dy ? v - iy : 1 - v + iy) * (dz ? w - iz : 1 - w + iz)
        if (!weight) continue
        const slot = 2 * (ix + dx + width * (iy + dy + width * (iz + dz)))
        grid[slot] += weight
        grid[slot + 1] += weight * p[i + 6]
      }
    }
    this.swimmer.step(dt)
    for (let i = 0; i < grid.length; i++) this.volume[i] = Math.min(255, grid[i] * 370)
  }
}

const rest = [0.41, 0.68, 0.48, 0.54, 0.74, 0.56, 0.48, 0.89, 0.65, 0.61, 0.49, 0.53]
const parent = [1, 0, 1, 0]
const limit = (v: number, max: number) => Math.max(-max, Math.min(max, v))

class Swimmer {
  readonly state = new Float32Array(rest.length * 2)
  readonly displacement = this.state.subarray(0, rest.length)
  private velocity = this.state.subarray(rest.length)
  private flow = new Float32Array(rest.length)
  private mass = new Float32Array(parent.length)

  recoil(dx: number, dy: number, force: number) {
    const push = (force * 0.29) / Math.max(0.12, Math.hypot(dx, dy))
    this.velocity[0] = limit(this.velocity[0] - dx * push, 0.46)
    this.velocity[1] = limit(this.velocity[1] - dy * push, 0.46)
    this.velocity[2] = limit(this.velocity[2] + 0.18 * force, 0.35)
  }

  couple(p: Float32Array, i: number, dt: number, oldX: number, oldY: number, oldZ: number) {
    for (let j = 0; j < rest.length; j += 3) {
      const x = p[i] - rest[j] - this.displacement[j]
      const y = p[i + 1] - rest[j + 1] - this.displacement[j + 1]
      const z = (p[i + 2] - rest[j + 2] - this.displacement[j + 2]) * 0.55
      const weight = 1 - (x * x + y * y + z * z) / 0.018
      if (weight <= 0) continue
      this.mass[j / 3] += weight
      for (let k = 0; k < 3; k++) {
        this.flow[j + k] += (weight * (p[i + k] - (k === 0 ? oldX : k === 1 ? oldY : oldZ))) / dt
        p[i + k + 3] += (this.velocity[j + k] - p[i + k + 3]) * weight * dt * 2
      }
    }
  }

  step(dt: number) {
    const d = this.displacement
    for (let i = 0; i < d.length; i++) {
      const joint = Math.floor(i / 3)
      const neighbor = parent[joint] * 3 + (i % 3)
      const current = this.flow[i] / Math.max(1, this.mass[joint])
      const spring = joint < 2 ? 18 : 9
      const acceleration = (d[neighbor] - d[i]) * spring - 10 * d[i] + 5 * (current - this.velocity[i])
      this.velocity[i] += dt * acceleration
    }
    for (let i = 0; i < d.length; i++) d[i] = limit(d[i] + dt * this.velocity[i], 0.058)
    this.flow.fill(0)
    this.mass.fill(0)
  }
}
