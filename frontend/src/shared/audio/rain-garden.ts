const melodies = {
  invite: [[0, 493.88, .38], [.214, 739.99, .52]],
  remote: [[0, 659.25, .12], [.087, 659.25, .12], [.21, 987.77, .29]],
  join: [[0, 493.88, .17], [.091, 739.99, .17], [.195, 493.88, .31]],
  leave: [[0, 880, .16], [.115, 587.33, .32]],
} as const

export type Sound = 'message' | keyof typeof melodies

export function renderSound(context: AudioContext, sound: Sound) {
  const rate = context.sampleRate
  const buffer = context.createBuffer(1, Math.ceil(.85 * rate), rate)
  const samples = buffer.getChannelData(0)
  let seed = 829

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
