import { useEffect, useRef, useState } from 'react'
import { stations } from './stations'

function withoutTrailingSlashes(url: string) {
  let end = url.length
  while (end > 0 && url[end - 1] === '/') end--
  return url.slice(0, end)
}

const radioBase = import.meta.env.VITE_RADIO_BASE_URL
const audioBase = radioBase && withoutTrailingSlashes(radioBase)

export function useRadioPlayback(initial = 0, notify?: (message: string) => void) {
  const [tuned, setTuned] = useState(initial)
  const [tracks, setTracks] = useState(() => stations.map(() => 0))
  const [playing, setPlaying] = useState(!audioBase)
  const [duration, setDuration] = useState(180)
  const player = useRef<HTMLAudioElement | null>(null)
  const [volume, setVolume] = useState(60)
  const [elapsed, setElapsed] = useState(audioBase ? 0 : 42)
  useEffect(() => {
    if (audioBase || !playing) return
    const timer = setInterval(() => setElapsed((t) => t + 1), 1000)
    return () => clearInterval(timer)
  }, [playing])
  useEffect(() => {
    if (audioBase || elapsed < 180) return
    setTracks((previous) => previous.map((track, i) => (i === tuned ? (track + 1) % stations[i].songs.length : track)))
    setElapsed(0)
  }, [elapsed, tuned])
  useEffect(() => {
    if (player.current) player.current.volume = volume / 100
  }, [volume])
  useEffect(
    () => () => {
      const audio = player.current
      if (!audio) return
      player.current = null
      audio.ontimeupdate = audio.ondurationchange = null
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    },
    [],
  )

  function play(index = tuned, track = tracks[index]) {
    if (index !== tuned || track !== tracks[index]) setElapsed(0)
    setTuned(index)
    if (track !== tracks[index]) setTracks(tracks.map((n, i) => (i === index ? track : n)))
    const song = stations[index].songs[track]
    if (notify) notify(song.title + ' · ' + song.artist)
    if (!audioBase) {
      setPlaying(true)
      return
    }
    const audio = (player.current ??= new Audio())
    const url = audioBase + '/' + song.file
    if (audio.getAttribute('src') !== url || audio.error) {
      setElapsed(0)
      setDuration(0)
      audio.src = url
    }
    audio.volume = volume / 100
    audio.ontimeupdate = () => setElapsed(audio.currentTime)
    audio.ondurationchange = () => {
      if (Number.isFinite(audio.duration)) setDuration(audio.duration)
    }
    setPlaying(true)
    void audio.play().catch((error) => {
      if (player.current !== audio || audio.getAttribute('src') !== url || error.name === 'AbortError') return
      setPlaying(false)
      if (notify) notify(error.name === 'NotAllowedError' ? 'Press play' : 'Track unavailable')
    })
  }
  function skip(delta: number) {
    const length = stations[tuned].songs.length
    play(tuned, (tracks[tuned] + delta + length) % length)
  }
  useEffect(() => {
    const audio = player.current
    if (!audio || !playing) return
    audio.onended = () => skip(1)
    audio.onerror = () => {
      setPlaying(false)
      if (notify) notify('Track unavailable')
    }
    return () => {
      audio.onended = null
      audio.onerror = null
    }
  })

  function pause() {
    if (player.current) player.current.pause()
    setPlaying(false)
    if (notify) notify('Paused')
  }

  return {
    tuned,
    song: stations[tuned].songs[tracks[tuned]],
    playing,
    elapsed,
    duration,
    volume,
    setVolume,
    play,
    pause,
    skip,
  }
}
