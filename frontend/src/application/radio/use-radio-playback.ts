import { toast } from '../../components/ui/toast'
import { HardwareVolume, useSoundPreference } from '../../shared/audio/use-sound'
import { useContext, useEffect, useRef, useState } from 'react'
import { stations } from './stations'
import { carriers, stationAt } from './schedule'

const audioBase = import.meta.env.VITE_RADIO_BASE_URL || (import.meta.env.MODE === 'civo' ? '/api/radio' : '')
const preloadCount = 2
const loginPrompt = 'radio-login'

function requestLogin() {
  toast.info('Sign in to listen to Radio', {
    id: loginPrompt,
    action: { label: 'Sign in', onAction: () => window.location.assign('/auth/google?' + new URLSearchParams({ next: '/?app=radio' })) },
  })
}

function source(file: string) {
  if (file.startsWith('studio/')) return '/' + file
  if (audioBase === '/api/radio') return audioBase + '?file=' + encodeURIComponent(file)
  return audioBase + (audioBase.endsWith('/') ? '' : '/') + file
}

export type Status = 'paused' | 'loading' | 'playing' | 'error'

function dispose(audio: HTMLAudioElement) {
  audio.onloadedmetadata = audio.onplaying = audio.onpause = audio.onwaiting = audio.onended = audio.onerror = audio.ontimeupdate = null
  audio.pause()
  audio.removeAttribute('src')
  audio.load()
}

export function useRadioPlayback(initial: number, region: number, notify?: (message: string) => void, guest = false) {
  const [now, setNow] = useState(() => stationAt(initial, Date.now(), region))
  const [status, setStatus] = useState<Status>(audioBase ? 'paused' : 'playing')
  const player = useRef<HTMLAudioElement | null>(null)
  const boundary = useRef(0)
  const check = useRef<AbortController | null>(null)
  const progressRef = useRef<HTMLSpanElement>(null)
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
  useEffect(() => stop, [])

  function stop() {
    if (check.current) check.current.abort()
    check.current = null
    toast.dismiss(loginPrompt)
    clearTimeout(boundary.current)
    boundary.current = 0
    const audio = player.current
    if (audio) dispose(audio)
  }

  function play(station = now.station) {
    const { muted: silent, level } = gain.current
    stop()
    const read = () => stationAt(station, Date.now(), region)
    const started = Date.now()
    const start = stationAt(station, started, region)
    setNow(start)
    if (guest && audioBase === '/api/radio') return requestLogin()
    if (!audioBase) {
      setStatus('playing')
      return
    }
    const endsAt = started + start.song.durationMs - Math.round(start.timestamp * 1000)
    boundary.current = window.setTimeout(() => play(station), Math.max(0, endsAt - Date.now()))
    setStatus('loading')
    const audio = player.current || new Audio()
    player.current = audio
    audio.muted = silent
    audio.volume = level
    const src = source(start.song.file)
    audio.src = src
    function paintProgress() {
      const bar = progressRef.current
      if (bar) bar.style.width = audio.currentTime * 100000 / start.song.durationMs + '%'
    }
    let waitingForSeek = false
    let stalled: { position?: number } | undefined
    function sync() {
      const live = read()
      if (live.song.file !== start.song.file) return play(station)
      if (!audio.seeking) {
        if (waitingForSeek) waitingForSeek = false
        else if (Math.abs(audio.currentTime - live.timestamp) > 0.35) {
          waitingForSeek = true
          audio.currentTime = live.timestamp
        }
      }
      paintProgress()
      setNow(live)
    }
    audio.onloadedmetadata = sync
    audio.onplaying = () => {
      stalled = undefined
      setStatus('playing')
      sync()
    }
    audio.onwaiting = () => {
      stalled = {}
      setStatus('loading')
    }
    audio.onpause = () => {
      if (!audio.paused || audio.ended || audio.error) return
      stop()
      setStatus('paused')
    }
    audio.ontimeupdate = () => {
      if (audio.paused || audio.seeking) return
      if (stalled) {
        if (stalled.position !== undefined && audio.currentTime > stalled.position) {
          stalled = undefined
          waitingForSeek = false
          setStatus('playing')
        } else stalled.position = audio.currentTime
      }
      paintProgress()
    }
    audio.onended = () => {
      if (read().song.file !== start.song.file) play(station)
    }
    const ticket = boundary.current
    function fail(message: string) {
      if (player.current !== audio || boundary.current !== ticket) return
      stop()
      setStatus('error')
      if (notify) notify(message)
      if (message === 'Track unavailable' && src.startsWith('/api/radio?')) {
        const probe = new AbortController()
        check.current = probe
        void fetch(src, { method: 'HEAD', signal: probe.signal }).then(response => {
          if (!probe.signal.aborted && response.status === 401) requestLogin()
        }).catch(() => {})
      }
    }
    audio.onerror = () => fail('Track unavailable')
    void audio.play().catch((error) => fail(error.name === 'NotAllowedError' ? 'Press play' : 'Track unavailable'))
  }

  function toggleSound() {
    if (status === 'paused' || status === 'error') {
      gain.current.muted = false
      setMuted(false)
      return play()
    }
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
    progressRef,
    volume,
    setVolume,
    play,
    muted,
    toggleSound,
  }
}
