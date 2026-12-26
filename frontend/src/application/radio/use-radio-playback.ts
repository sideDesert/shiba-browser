import { HardwareVolume, useSoundPreference } from '../../shared/audio/use-sound'
import { useContext, useEffect, useRef, useState } from 'react'
import { stations } from './stations'
import { announce } from './announcer'
import { carriers, stationAt } from './schedule'

const audioBase = import.meta.env.VITE_RADIO_BASE_URL
const preloadCount = 2

function source(file: string) {
  return audioBase + (audioBase.endsWith('/') ? '' : '/') + file
}

export type Status = 'paused' | 'loading' | 'playing' | 'error'

function dispose(audio: HTMLAudioElement) {
  audio.onloadedmetadata = audio.onplaying = audio.onwaiting = audio.onended = audio.onerror = audio.ontimeupdate = null
  audio.pause()
  audio.removeAttribute('src')
  audio.load()
}

export function useRadioPlayback(initial: number, region: number, notify?: (message: string) => void) {
  const [now, setNow] = useState(() => stationAt(initial, Date.now(), region))
  const [status, setStatus] = useState<Status>(audioBase ? 'paused' : 'playing')
  const player = useRef<HTMLAudioElement | null>(null)
  const boundary = useRef(0)
  const gain = useRef({ muted: false, level: 0 })
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(60)
  const [enabled] = useSoundPreference('all')
  const master = useContext(HardwareVolume)
  const level = enabled ? (master * volume) / 10000 : 0

  useEffect(() => {
    if (!audioBase || !audioBase.startsWith('/_radio/')) return
    const files = now.voice ? [] : [now.song.file]
    if (status === 'playing') {
      const songs = stations[now.station].songs
      for (let i = 1; i <= preloadCount; i++) files.push(songs[(now.index + i) % songs.length].file)
      const band = carriers(region)
      if (band.length > 1) {
        for (const delta of [-1, 1]) {
          const adjacent = band[(band.indexOf(now.station) + delta + band.length) % band.length]
          const live = stationAt(adjacent, Date.now(), region)
          if (!live.voice) files.push(live.song.file)
        }
      }
    }
    const controller = new AbortController()
    for (const file of files) {
      void fetch(source(file), { method: 'HEAD', signal: controller.signal }).catch(() => {})
    }
    return () => controller.abort()
  }, [region, now.station, now.index, now.song.file, now.voice, status])

  useEffect(() => {
    if (audioBase || status !== 'playing') return
    const timer = setInterval(() => setNow(stationAt(now.station, Date.now(), region)), 1000)
    return () => clearInterval(timer)
  }, [status, now.station, region])
  useEffect(() => {
    gain.current.level = level
    if (player.current) player.current.volume = level
  }, [level])
  useEffect(() => {
    if (window.speechSynthesis) window.speechSynthesis.getVoices()
    return stop
  }, [])
  useEffect(() => {
    if (!audioBase || !now.voice || status !== 'playing' || muted) return
    const live = stationAt(now.station, Date.now(), region)
    if (live.song.file === now.song.file) return announce(live, level)
  }, [now.song.file, now.station, now.voice, region, level, muted, status])

  function stop() {
    clearTimeout(boundary.current)
    const audio = player.current
    player.current = null
    if (audio) dispose(audio)
  }

  function play(station = now.station) {
    const { muted: silent, level } = gain.current
    stop()
    const read = () => stationAt(station, Date.now(), region)
    const started = Date.now()
    const start = stationAt(station, started, region)
    setNow(start)
    if (!audioBase) {
      setStatus('playing')
      return
    }
    const endsAt = started + start.song.durationMs - Math.round(start.timestamp * 1000)
    function advance() {
      const remaining = endsAt - Date.now()
      if (remaining <= 0) return play(station)
      if (start.voice) setNow(read())
      boundary.current = window.setTimeout(advance, start.voice ? Math.min(500, remaining) : remaining)
    }
    advance()
    if (start.voice) {
      setStatus('playing')
      return
    }
    setStatus('loading')
    const audio = new Audio()
    player.current = audio
    audio.muted = silent
    audio.volume = level
    audio.src = source(start.song.file)
    function sync() {
      const live = read()
      if (live.song.file !== start.song.file) return play(station)
      if (Math.abs(audio.currentTime - live.timestamp) > 0.35) audio.currentTime = live.timestamp
      setNow(live)
    }
    audio.onloadedmetadata = sync
    audio.onplaying = () => {
      setStatus('playing')
      sync()
    }
    audio.onwaiting = () => setStatus('loading')
    audio.ontimeupdate = () => {
      if (!audio.paused && !audio.seeking) setNow({ ...start, timestamp: audio.currentTime })
    }
    audio.onended = () => {
      if (read().song.file !== start.song.file) play(station)
    }
    function fail(message: string) {
      if (player.current !== audio) return
      stop()
      setStatus('error')
      if (notify) notify(message)
    }
    audio.onerror = () => fail('Track unavailable')
    void audio.play().catch((error) => fail(error.name === 'NotAllowedError' ? 'Press play' : 'Track unavailable'))
  }

  function toggleSound() {
    if (status === 'paused' || status === 'error') return play()
    if (player.current) player.current.muted = !muted
    gain.current.muted = !muted
    setMuted(!muted)
  }

  return {
    tuned: now.station,
    song: now.song,
    status,
    elapsed: now.timestamp,
    duration: now.song.durationMs / 1000,
    volume,
    setVolume,
    play,
    muted,
    toggleSound,
  }
}
