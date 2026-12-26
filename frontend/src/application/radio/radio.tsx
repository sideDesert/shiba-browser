import { useEffect, useRef, useState } from 'react'
import { Dial, playCue, type Key } from './dial'
import { Case, Reels, Speaker, TapeLabel } from './hardware'
import { StationPrint } from './print'
import { Screen } from './screen'
import { carriers } from './schedule'
import { distance, wrap as modulo } from './stations'
import { useRadioPlayback } from './use-radio-playback'

export function useReceiver(station = 0, region = station === 2 ? 4 : 0) {
  const band = carriers(region)
  const initial = Math.max(0, band.indexOf(station))
  const wrap = (value: number) => modulo(value, band.length)
  const [position, setPosition] = useState(initial)
  const [menu, setMenu] = useState(false)
  const [menuPosition, setMenuPosition] = useState(initial)
  const selected = wrap(Math.round(menuPosition))
  const [notice, setNotice] = useState('')
  const [fast, setFast] = useState(false)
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
  function flash(message: string) {
    clearTimeout(messageTimer.current)
    setNotice(message)
    messageTimer.current = window.setTimeout(() => setNotice(''), 1500)
  }
  const { tuned, song, status, duration, elapsed, volume, setVolume, play, muted, toggleSound } = useRadioPlayback(band[initial], region, flash)
  const current = band.indexOf(tuned)

  const playing = status === 'playing'
  function moveTo(value: number) {
    location.current = value
    setPosition(value)
  }
  function settle(index: number) {
    cancelAnimationFrame(frame.current)
    const start = location.current
    const delta = distance(index - start, band.length)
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
    if (band.length === 1) return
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
    else tune(wrap(Math.round(location.current)))
  }
  function tune(index: number) {
    if (index === current) settle(index)
    else choose(index)
  }
  function choose(index: number) {
    setNotice('')
    if (index !== current) playCue('tune', volume)
    if (menu) moveTo(menuPosition)
    setMenu(false)
    settle(index)
    play(band[index])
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
        settle(current)
      }
    } else if (key === 'center') choose(menu ? selected : target.current)
    else if (key === 'play') {
      setNotice('')
      toggleSound()
    } else step(key === 'next' ? 1 : -1)
  }
  function step(delta: number) {
    if (menu) return turn(delta)
    tune(wrap(target.current + delta))
    setNotice('')
  }
  return {
    position,
    band,
    playing,
    fast,
    step,
    press,
    dial: {
      stationCount: band.length,
      position: menu ? menuPosition : position,
      volume,
      silent: muted || status === 'paused' || status === 'error',
      onKey: press,
      onTurn: turn,
      onRelease: release,
      onVolume: (level: number) => {
        setVolume(level)
        flash('Volume ' + level + '%')
      },
    },
    screen: {
      band,
      position,
      song,
      selected,
      menuPosition,
      volume,
      status,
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

export function Radio({ initial = 0, region = initial === 2 ? 4 : 0, active = true }: {
  initial?: number; region?: number; active?: boolean
}) {
  const receiver = useReceiver(initial, region)
  useEffect(() => {
    if (!active) return
    function keydown(e: KeyboardEvent) {
      const focus = e.target
      if (focus instanceof HTMLElement && focus !== document.body && !focus.closest('[aria-label="Meridian Acoustics MR 071"]')) return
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
  }, [receiver, active])
  return (
    <div
      className="w-[min(100cqw,clamp(286px,55.5cqh,444px))] select-none [container-type:inline-size]"
      aria-label="Meridian Acoustics MR 071"
    >
      <Case>
        <StationPrint band={receiver.band} position={receiver.position} />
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
