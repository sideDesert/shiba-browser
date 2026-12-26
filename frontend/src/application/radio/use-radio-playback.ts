import { useEffect, useRef, useState } from 'react'
import { stations, wrap } from './stations'
import { stationAt } from './schedule'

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

export function useRadioPlayback(initial = 0, notify?: (message: string) => void) {
  const [now, setNow] = useState(() => stationAt(initial, Date.now()))
  const [status, setStatus] = useState<Status>(audioBase ? 'paused' : 'playing')
  const player = useRef<HTMLAudioElement | null>(null)
  const [volume, setVolume] = useState(60)
  const shift = useRef(0)

  useEffect(() => {
    if (!audioBase || !audioBase.startsWith('/_radio/')) return
    const files = [now.song.file]
    if (status === 'playing') {
      const songs = stations[now.station].songs
      for (let i = 1; i <= preloadCount; i++) files.push(songs[(now.index + i) % songs.length].file)
      for (const delta of [-1, 1]) files.push(stationAt(wrap(now.station + delta), Date.now()).song.file)
    }
    const controller = new AbortController()
    for (const file of files) {
      void fetch(source(file), { method: 'HEAD', signal: controller.signal }).catch(() => {})
    }
    return () => controller.abort()
  }, [now.station, now.index, now.song.file, status])

  useEffect(() => {
    if (audioBase || status !== 'playing') return
    const timer = setInterval(() => setNow(stationAt(now.station, Date.now() + shift.current)), 1000)
    return () => clearInterval(timer)
  }, [status, now.station])
  useEffect(() => {
    if (player.current) player.current.volume = volume / 100
  }, [volume])
  useEffect(() => stop, [])

  function stop() {
    const audio = player.current
    player.current = null
    if (audio) dispose(audio)
  }

  function play(station = now.station, shiftMs = 0) {
    stop()
    shift.current = shiftMs
    const read = () => stationAt(station, Date.now() + shiftMs)
    const start = read()
    setNow(start)
    if (!audioBase) {
      setStatus('playing')
      return
    }
    setStatus('loading')
    const audio = new Audio()
    player.current = audio
    audio.volume = volume / 100
    audio.src = source(start.song.file)
    function sync() {
      const live = read()
      if (live.index !== start.index) return play(station, shiftMs)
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
      const live = read()
      const remaining = live.song.durationMs - Math.round(live.timestamp * 1000)
      if (live.index === start.index && remaining < 1000) {
        window.setTimeout(() => {
          if (player.current === audio) play(station, shiftMs)
        }, remaining)
      } else play(station, shiftMs)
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

  function skip(delta: number) {
    const songs = stations[now.station].songs
    const index = (now.index + delta + songs.length) % songs.length
    const start = songs.slice(0, index).reduce((sum, song) => sum + song.durationMs, 0)
    play(now.station, start - Date.now())
  }

  function pause() {
    stop()
    setStatus('paused')
    if (notify) notify('Paused')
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
    pause,
    skip,
  }
}
