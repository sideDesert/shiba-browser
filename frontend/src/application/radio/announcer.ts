import type { stationAt } from './schedule'

const profiles = {
  pacific: ['Samantha', 1.07, 1.08],
  continental: ['Moira', 0.98, 0.94],
  desert: ['Rishi', 0.89, 0.86],
  velvet: ['Daniel', 0.92, 0.82],
  groove: ['Karen', 1.09, 1.15],
  public: ['Reed', 1, 0.9],
} as const

function cast(role: keyof typeof profiles) {
  const voices = speechSynthesis.getVoices().filter((v) => v.localService && v.lang.toLowerCase().startsWith('en'))
  const roles = Object.keys(profiles) as Array<keyof typeof profiles>
  const chosen = new Map<keyof typeof profiles, SpeechSynthesisVoice>()
  for (const key of roles) {
    const match = voices.findIndex((v) => v.name.includes(profiles[key][0]))
    if (match >= 0) chosen.set(key, voices.splice(match, 1)[0])
  }
  const rest = roles.filter((key) => !chosen.has(key))
  return chosen.get(role) ?? voices[rest.indexOf(role) % voices.length] ?? chosen.values().next().value
}

export function announce(segment: ReturnType<typeof stationAt>, level: number) {
  if (!segment.voice || !level || !window.speechSynthesis || speechSynthesis.speaking || speechSynthesis.pending) return
  const voice = cast(segment.voice)
  if (!voice) return
  const [, rate, pitch] = profiles[segment.voice]
  const words = segment.song.title.split(' ')
  const seconds = segment.song.durationMs / 1000
  const remaining = seconds - segment.timestamp
  if (remaining < 0.5) return
  const tail = words.slice(Math.floor((words.length * segment.timestamp) / seconds))
  const line = new SpeechSynthesisUtterance(tail.join(' '))
  line.voice = voice
  line.pitch = pitch
  line.volume = level
  line.rate = Math.max(rate, (tail.length * 60) / (remaining * 145))
  let active = true
  line.onend = line.onerror = () => {
    active = false
  }
  speechSynthesis.speak(line)
  return () => {
    if (active) speechSynthesis.cancel()
    active = false
  }
}
