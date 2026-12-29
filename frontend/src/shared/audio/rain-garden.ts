const melodies = {
  invite: [[0, 493.88, .38], [.214, 739.99, .52]],
  remote: [[0, 659.25, .12], [.087, 659.25, .12], [.21, 987.77, .29]],
  join: [[0, 493.88, .17], [.091, 739.99, .17], [.195, 493.88, .31]],
  leave: [[0, 880, .16], [.115, 587.33, .32]],
} as const

export type SliderSound = 'tick' | 'felt' | 'brass' | 'cassette' | 'bronze' | 'steel' | 'bakelite'
const motorGain = 8
const motors = {
  extend: { duration: .1, rpm: 5880, gain: motorGain },
  retract: { duration: .08, rpm: 7140, gain: motorGain },
  traverse: { duration: .14, rpm: 5100, gain: .72 * motorGain },
}

export function isMotor(sound: Sound): sound is keyof typeof motors {
  return typeof sound === 'string' && Object.hasOwn(motors, sound)
}

type DisplayCue = {
  voice: 'pulse' | 'reed' | 'glass'
  pitches: readonly number[]
}

type Recording = { stereoPcm16Planes: string, sampleRate: number }

export type HardwareSound = DisplayCue | keyof typeof motors | Recording | 'tune' | 'latch' | 'release' | 'turn' | SliderSound
export type Sound = 'message' | keyof typeof melodies | HardwareSound

export function renderSound(context: AudioContext, sound: Sound) {
  if (typeof sound === 'object' && 'stereoPcm16Planes' in sound) {
    const bytes = atob(sound.stereoPcm16Planes)
    const samples = bytes.length / 2
    const buffer = context.createBuffer(2, samples / 2, sound.sampleRate)
    for (let channel = 0; channel < 2; channel++) {
      const output = buffer.getChannelData(channel)
      for (let frame = 0; frame < buffer.length; frame++) {
        const i = frame * 2 + channel
        const low = bytes.charCodeAt(i)
        const high = bytes.charCodeAt(samples + i)
        output[frame] = ((high < 128 ? high : high - 256) * 256 + low) / 32768
      }
    }
    return buffer
  }

  const rate = context.sampleRate
  const duration = typeof sound === 'object' ? .16 : isMotor(sound) ? motors[sound].duration : sound === 'message' || sound in melodies ? .85 : .085
  const buffer = context.createBuffer(1, Math.ceil(duration * rate), rate)
  const samples = buffer.getChannelData(0)
  let seed = 829

  if (isMotor(sound)) {
    const { rpm, gain } = motors[sound]
    const tau = 2 * Math.PI
    const brushFilter = 1 - Math.exp(-tau * 1850 / rate)
    const bodyFilter = 1 - Math.exp(-tau * 670 / rate)
    let shaft = 0, brush = 0, body = 0
    for (let i = 0; i < samples.length; i++) {
      const time = i / rate
      const remaining = (samples.length - i - 1) / rate
      const speed = (1 - Math.exp(-time / .006)) * (1 - Math.exp(-remaining / .007))
      shaft += tau * rpm / (60 * rate) * speed * (1 + .018 * Math.sin(shaft))
      seed = seed * 16807 % 2147483647
      brush += brushFilter * (seed / 1073741824 - 1 - brush)
      body += bodyFilter * (brush - body)
      const contact = (.5 + .5 * Math.cos(shaft * 6)) ** 5
      const winding = Math.sin(shaft * 2) + .8 * Math.sin(shaft * 6)
      const gear = Math.sin(shaft * 11 + .52 * Math.sin(shaft)) + .3 * Math.sin(shaft * 22)
      const friction = (brush - body) * (.4 + 1.8 * contact)
      samples[i] = gain * speed * (.0022 * winding + .0015 * gear + .003 * friction + .003 * (contact - .246))
    }
    return buffer
  }

  function hit(delay: number, length: number, from: number, to: number, gain: number, noise = false) {
    let phase = 0, low = 0, previous = 0
    const offset = Math.round(delay * rate)
    for (let i = 0; i < length * rate; i++) {
      const time = i / rate
      const progress = time / length
      const hz = to + (from - to) * Math.exp(-6 * progress)
      phase += 2 * Math.PI * hz / rate
      seed = seed * 16807 % 2147483647
      let wave = Math.sin(phase)
      if (noise) {
        low += (seed / 1073741824 - 1 - low) * (1 - Math.exp(-6.28 * hz / rate))
        previous += (low - previous) * .04
        wave = (low - previous) * 2.4
      }
      samples[offset + i] += gain * wave * (1 - Math.exp(-time / .0016)) * Math.exp(-5 * progress) * (1 - progress * progress)
    }
  }

  function bamboo(delay: number, pitch: number, volume: number) {
    hit(delay, .19, pitch * 1.03, pitch, .049 * volume)
    hit(delay, .073, pitch * 2.72, pitch * 2.68, .015 * volume)
    hit(delay, .04, 1900, 620, .018 * volume, true)
  }

  if (typeof sound === 'object') {
    const { voice, pitches } = sound
    pitches.forEach((hz, index) => {
      const at = index * (voice === 'pulse' ? .026 : .042)
      if (voice === 'pulse') {
        hit(at, .035, hz, hz, .056)
        hit(at, .019, hz * 3, hz * 3, .012)
      } else if (voice === 'reed') {
        hit(at, .084, hz * 1.13, hz, .069)
        hit(at, .041, hz * 2, hz * 2, .021)
        hit(at, .018, 2200, 750, .023, true)
      } else {
        hit(at, .118, hz, hz, .032)
        hit(at, .057, hz * 2.71, hz * 2.71, .009)
        hit(at, .071, hz * 1.5, hz * 1.5, .011)
      }
    })
    return buffer
  }
  if (sound === 'tune') {
    hit(0, .038, 640, 640, .079)
    hit(0, .018, 1920, 1920, .013)
    hit(.023, .062, 960, 960, .071)
    hit(.023, .045, 1920, 1920, .012)
    return buffer
  }
  if (sound === 'tick') {
    hit(0, .012, 4900, 2200, .035, true)
    hit(0, .036, 980, 470, .053, true)
    hit(.001, .068, 182, 182, .037)
    hit(.002, .031, 450, 450, .016)
    return buffer
  }
  if (sound === 'bronze') {
    hit(0, .014, 5200, 1900, .046, true)
    hit(0, .032, 1050, 500, .041, true)
    hit(.001, .056, 205, 205, .032)
    hit(.001, .041, 1120, 1120, .016)
    return buffer
  }
  if (sound === 'steel') {
    hit(0, .009, 7900, 3100, .064, true)
    hit(.001, .024, 580, 580, .03)
    hit(.001, .031, 1890, 1890, .019)
    hit(.001, .017, 3950, 3950, .009)
    return buffer
  }
  if (sound === 'bakelite') {
    hit(0, .017, 3700, 1400, .066, true)
    hit(.001, .039, 285, 285, .04)
    hit(.002, .024, 750, 750, .018)
    hit(.004, .012, 2700, 900, .036, true)
    return buffer
  }
  if (sound === 'felt') {
    hit(0, .032, 1150, 350, .065, true)
    hit(.001, .061, 128, 128, .048)
    return buffer
  }
  if (sound === 'brass') {
    hit(0, .013, 6800, 2100, .06, true)
    hit(.001, .046, 1380, 1380, .018)
    hit(.001, .026, 3210, 3210, .01)
    hit(.002, .03, 415, 415, .022)
    return buffer
  }
  if (sound === 'cassette') {
    hit(0, .015, 3300, 1100, .057, true)
    hit(.012, .017, 5400, 2700, .078, true)
    hit(.013, .036, 1240, 700, .068, true)
    hit(.014, .04, 214, 214, .028)
    return buffer
  }
  if (sound === 'turn') {
    hit(0, .014, 6800, 2700, .065, true)
    hit(.004, .031, 1150, 540, .085, true)
    hit(.004, .058, 1820, 1820, .012)
    hit(.004, .036, 3120, 3120, .008)
    return buffer
  }
  if (sound === 'latch') {
    hit(0, .012, 7200, 3900, .15, true)
    hit(.001, .023, 1700, 1100, .11, true)
    hit(.008, .012, 8900, 5200, .29, true)
    hit(.008, .037, 1200, 780, .24, true)
    hit(.010, .048, 125, 125, .065)
    return buffer
  }
  if (sound === 'release') {
    hit(0, .014, 3200, 1800, .14, true)
    hit(.003, .032, 850, 620, .12, true)
    hit(.011, .026, 1600, 3900, .053, true)
    hit(.032, .013, 7300, 3600, .185, true)
    hit(.032, .041, 1850, 920, .165, true)
    hit(.033, .05, 238, 238, .045)
    hit(.035, .024, 690, 690, .025)
    hit(.046, .016, 4200, 2100, .072, true)
    return buffer
  }
  if (sound === 'message') {
    bamboo(0, 392, .87)
    bamboo(.075, 587, .94)
    return buffer
  }
  const invite = sound === 'invite'
  const notes = melodies[sound]
  notes.forEach(([delay, pitch, length], index) => {
    const last = index === notes.length - 1
    const volume = last ? 1 : .82
    bamboo(delay, pitch, volume * (invite ? .48 : .69))
    hit(delay, length, pitch, pitch, (invite ? .034 : .025) * volume)
    hit(delay, length * .71, pitch * 2.006, pitch * 2.006, .009 * volume)
    if (last) hit(delay + .012, length * .93, pitch * 1.5, pitch * 1.5, invite ? .010 : .006)
  })
  return buffer
}
