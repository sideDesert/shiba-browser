import { useEffect, useRef, useState } from 'react'
import { Dial, playCue, type Key } from './dial'
import { Case, Reels, Speaker, TapeLabel } from './hardware'
import { StationPrint } from './print'
import { Screen } from './screen'
import { distance, stations, wrap } from './stations'

function withoutTrailingSlashes(url: string) {
  let end = url.length
  while (end > 0 && url[end - 1] === '/') end--
  return url.slice(0, end)
}

const radioBase = import.meta.env.VITE_RADIO_BASE_URL
const audioBase = radioBase && withoutTrailingSlashes(radioBase)

export function useReceiver(initial = 0) {
  const [position, setPosition] = useState(initial)
  const [tuned, setTuned] = useState(initial)
  const [menu, setMenu] = useState(false)
  const [menuPosition, setMenuPosition] = useState(initial)
  const selected = wrap(Math.round(menuPosition))
  const [playing, setPlaying] = useState(!audioBase)
  const [duration, setDuration] = useState(180)
  const player = useRef<HTMLAudioElement | null>(null)
  const [volume, setVolume] = useState(60)
  const [notice, setNotice] = useState('')
  const [fast, setFast] = useState(false)
  const [elapsed, setElapsed] = useState(audioBase ? 0 : 42)
  const tracks = useRef(stations.map(() => 0))
  const location = useRef(initial)
  const target = useRef(initial)
  const frame = useRef(0)
  const messageTimer = useRef(0)
  const motorTimer = useRef(0)
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current)
      clearTimeout(messageTimer.current)
      clearTimeout(motorTimer.current)
    },
    [],
  )
  useEffect(() => {
    if (audioBase || !playing) return
    const timer = setInterval(() => setElapsed((t) => t + 1), 1000)
    return () => clearInterval(timer)
  }, [playing])
  useEffect(() => {
    if (audioBase || elapsed < 180) return
    tracks.current[tuned] = (tracks.current[tuned] + 1) % stations[tuned].songs.length
    setElapsed(0)
  }, [elapsed, tuned])
  function flash(message: string) {
    clearTimeout(messageTimer.current)
    setNotice(message)
    messageTimer.current = window.setTimeout(() => setNotice(''), 1500)
  }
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

  function playTrack(index: number) {
    const song = stations[index].songs[tracks.current[index]]
    flash(song.title + ' · ' + song.artist)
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
      flash(error.name === 'NotAllowedError' ? 'Press play' : 'Track unavailable')
    })
  }
  function skip(delta: number) {
    const length = stations[tuned].songs.length
    tracks.current[tuned] = (tracks.current[tuned] + delta + length) % length
    setElapsed(0)
    playTrack(tuned)
  }
  useEffect(() => {
    const audio = player.current
    if (!audio || !playing) return
    audio.onended = () => skip(1)
    audio.onerror = () => {
      setPlaying(false)
      flash('Track unavailable')
    }
    return () => {
      audio.onended = null
      audio.onerror = null
    }
  })
  function moveTo(value: number) {
    location.current = value
    setPosition(value)
  }
  function settle(index: number) {
    cancelAnimationFrame(frame.current)
    const start = location.current
    const delta = distance(index - start)
    target.current = wrap(index)
    if (Math.abs(delta) < 0.001 || matchMedia('(prefers-reduced-motion: reduce)').matches) return moveTo(wrap(index))
    const time = performance.now()
    function tick(now: number) {
      const t = Math.max(0, (now - time) / 430)
      if (t >= 1) return moveTo(wrap(index))
      const travel = t * t * (3 - 2 * t)
      moveTo(start + delta * travel)
      frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
  }
  function turn(delta: number) {
    setNotice('')
    if (menu) {
      setMenuPosition((value) => value + delta)
    } else {
      cancelAnimationFrame(frame.current)
      moveTo(location.current + delta)
      target.current = wrap(Math.round(location.current))
    }
  }
  function release() {
    if (menu) setMenuPosition(Math.round)
    else settle(Math.round(location.current))
  }
  function choose(index: number) {
    if (index !== tuned) {
      playCue('tune', volume)
      setElapsed(0)
    }
    if (menu) moveTo(menuPosition)
    setTuned(index)
    setMenu(false)
    settle(index)
    playTrack(index)
    spinReels()
  }
  function spinReels() {
    clearTimeout(motorTimer.current)
    setFast(true)
    motorTimer.current = window.setTimeout(() => setFast(false), 380)
  }
  function press(key: Key) {
    playCue('click', volume)
    if (key === 'menu') {
      setNotice('')
      setMenuPosition(target.current)
      setMenu(!menu)
      if (menu) {
        moveTo(menuPosition)
        settle(tuned)
      }
    } else if (key === 'center') choose(menu ? selected : target.current)
    else if (key === 'play') {
      if (!playing) return playTrack(tuned)
      if (player.current) player.current.pause()
      setPlaying(false)
      flash('Paused')
    } else {
      const delta = key === 'next' ? 1 : -1
      if (menu) return turn(delta)
      settle(tuned)
      spinReels()
      skip(delta)
    }
  }
  function step(delta: number) {
    if (menu) return turn(delta)
    settle(wrap(target.current + delta))
    setNotice('')
  }
  return {
    position,
    playing,
    fast,
    step,
    press,
    dial: {
      position: menu ? menuPosition : position,
      volume,
      onKey: press,
      onTurn: turn,
      onRelease: release,
      onVolume: (level: number) => {
        setVolume(level)
        flash('Volume ' + level + '%')
      },
    },
    screen: {
      position,
      tuned,
      selected,
      menuPosition,
      volume,
      playing,
      menu,
      progress: duration ? elapsed / duration : 0,
      notice,
      onTurn: turn,
      onRelease: release,
      onSelect: (index: number) => {
        playCue('click', volume)
        choose(index)
      },
    },
  }
}

export function Radio({ initial = 0 }: { initial?: number }) {
  const receiver = useReceiver(initial)
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (
        e.metaKey ||
        e.altKey ||
        e.ctrlKey ||
        (e.target instanceof HTMLElement && e.target.matches('input,textarea,select'))
      )
        return
      if (e.key.startsWith('Arrow')) {
        e.preventDefault()
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        receiver.step(e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1)
      } else if ((e.key === 'Escape' && receiver.screen.menu) || e.key === 'm') receiver.press('menu')
      else if ((e.key === 'Enter' || e.key === ' ') && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        receiver.press(e.key === ' ' ? 'play' : 'center')
      }
    }
    document.addEventListener('keydown', keydown)
    return () => document.removeEventListener('keydown', keydown)
  }, [receiver])
  return (
    <div
      className="w-[clamp(286px,min(92vw,49svh),444px)] select-none [container-type:inline-size]"
      aria-label="Meridian Acoustics MR 071"
    >
      <Case>
        <StationPrint position={receiver.position} />
        <div className="absolute left-[7.65%] top-[6.9%] w-[84.7%]">
          <Screen {...receiver.screen} />
        </div>
        <div className="absolute top-[53%] left-[25.7%] w-[48.6%]">
          <Reels playing={receiver.playing} fast={receiver.fast} />
        </div>
        <div className="absolute top-[62.7%] w-full h-[7.6%] bg-linear-to-b from-(--hardware-brass-stripe) from-50% to-(--hardware-red-stripe) to-50%" />
        <div className="absolute top-[61.9%] left-[10.6%] w-[38.5%] -rotate-12">
          <TapeLabel />
        </div>
        <div className="absolute top-[63.8%] right-[12%] w-[23%]">
          <Speaker />
        </div>
        <div className="absolute w-[50.5%] left-[24.75%] top-[68.9%]">
          <Dial {...receiver.dial} />
        </div>
      </Case>
    </div>
  )
}
