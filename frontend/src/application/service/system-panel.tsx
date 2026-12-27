import { settingsList, tubeCenter } from './service-classes'
import { type Ref, memo, useContext, useEffect, useRef, useState } from 'react'
import navigation from './settings-navigation.json'
import { PerformancePanel } from './settings-performance'
import type { useSettings } from './use-settings'
import { GlyphText } from '../../components/ui/glyph-text'
import { matrixDot } from '../../components/ui/matrix-path'
import { HardwareVolume, soundEnabled, useHardwareSound, useSoundPreference } from '../../shared/audio/use-sound'
import chime from '../hibari.wav'
import { MenuRow, SelectionLabel, ServiceKey, ServiceMenu } from './selection-label'

const system = navigation.tabs.find(tab => tab.id === 'system')!
const [startup, dial, preview] = system.contents!
const [test, performanceCheck] = system.subsections

function dots(width: number, height: number, lit: (x: number, y: number) => boolean) {
  let path = ''
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (lit(x, y)) path += matrixDot(x, y)
  return path
}

export const Speaker = memo(function Speaker() {
  const path = dots(129, 105, (x, y) => {
    const a = Math.abs(x - 64)
    const b = Math.abs(y - 52)
    if (a === 64 || b === 52) return a + b < 114
    if (a > 50 && b > 38) return Math.round(Math.hypot(a - 56, b - 44)) === 3
    const radius = Math.round(Math.hypot(a, b))
    return [12, 36, 42, 45].includes(radius) ||
      (radius < 12 && x % 2 === y % 2) || (radius > 14 && radius < 34 && b % 4 === 0)
  })
  return <svg className="max-h-full min-h-0 w-[72%] [filter:drop-shadow(0_0_.16cqw_currentColor)]" viewBox="0 0 129 105" aria-hidden="true">
    <path d={path} stroke="currentColor" strokeWidth=".76" strokeLinecap="round" />
  </svg>
})

export const Pattern = memo(function Pattern({ index }: { index: number }) {
  const path = dots(120, 64, (_, y) => !index || y % 2 === index - 1)
  return <path d={path} stroke="currentColor" strokeWidth=".65" strokeLinecap="round" />
})

export function DisplayTest({ panel }: { panel: Ref<HTMLDivElement> }) {
  const [index, setIndex] = useState(0)
  return <div className="system-test min-h-0 grid grid-rows-[minmax(0,1fr)_auto] justify-items-center py-[3cqw] gap-[2cqw] [--pitch:.32cqw]" ref={panel}>
    <div className="relative size-full">
      <svg className="absolute inset-0 size-full" viewBox="0 0 120 64" aria-hidden="true">
        <Pattern index={index} />
      </svg>
    </div>
    <div className="system-patterns flex w-full justify-between" role="group" aria-label={test.label}>
      {test.contents.map((label, i) => <ServiceKey key={label}
        aria-label={label} aria-pressed={index === i} onClick={() => setIndex(i)}>
        <SelectionLabel selected={index === i}>{label}</SelectionLabel>
      </ServiceKey>)}
    </div>
  </div>
}

export function SystemPanel({ state, panel }: {
  state: ReturnType<typeof useSettings>; panel: Ref<HTMLDivElement>
}) {
  const testing = state.page !== 'sections'
  const [ignition, setIgnition] = useSoundPreference('startup')
  const [clicks, setClicks] = useSoundPreference('dial')
  const [current, setCurrent] = useState(startup)
  const [status, setStatus] = useState<'' | 'PLAYING' | 'MUTED' | 'UNAVAILABLE'>('')
  const player = useRef<HTMLAudioElement>(null)
  const volume = useContext(HardwareVolume)
  const play = useHardwareSound()
  useEffect(() => {
    const audio = player.current
    if (!audio) return
    audio.volume = volume / 100
    if (!volume) audio.pause()
  }, [volume, testing])

  useEffect(() => {
    const audio = player.current
    return () => { if (audio) audio.pause() }
  }, [testing])

  if (state.page === 'performance') return <PerformancePanel check={state.check} panel={panel} />
  if (testing) return <DisplayTest panel={panel} />

  function listen() {
    const audio = player.current
    if (!audio) return
    if (!volume || !soundEnabled('all')) return setStatus('MUTED')
    if (!audio.paused) return audio.pause()
    audio.currentTime = 0
    void audio.play().catch(() => setStatus('UNAVAILABLE'))
  }

  const playing = status === 'PLAYING'
  const rows = [
    { label: startup, enabled: ignition, run: () => setIgnition(!ignition) },
    { label: dial, enabled: clicks, run: () => {
      setClicks(!clicks)
      if (!clicks) play('bakelite')
    } },
    { label: preview, run: listen },
    { label: test.label, run: () => { setStatus(''); state.navigate('detail') } },
    { label: performanceCheck.label, run: () => { setStatus(''); state.navigate('performance') } },
  ]

  return <div className={tubeCenter}>
    <figure className="system-readout max-h-full grid-rows-[minmax(0,1fr)_auto] mr-[6cqw] grid gap-[2cqw] justify-items-center [--pitch:.3cqw]">
      <audio ref={player} src={chime} preload="auto" onPlaying={() => setStatus('PLAYING')} onPause={() => setStatus('')} />
      <Speaker />
      <figcaption className={status ? undefined : 'handheld:pointer-coarse:hidden'} aria-live="polite"><GlyphText>{status || 'HIBARI / SHIBA II'}</GlyphText></figcaption>
    </figure>
    <ServiceMenu title={system.label}>
      <div className={`${settingsList} system-list [&&_button[aria-pressed=true]]:before:hidden`} ref={panel}>
        {rows.map(({ label, enabled, run }) =>
          <MenuRow key={label} label={label === preview && playing ? 'Stop chime' : label} selected={label === current}
            focus={() => setCurrent(label)} run={run} enabled={enabled} />
        )}
      </div>
    </ServiceMenu>
  </div>
}
