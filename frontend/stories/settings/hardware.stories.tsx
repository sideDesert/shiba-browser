import { type ReactNode } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { waitFor, expect, fireEvent, fn, userEvent } from 'storybook/test'
import { Backplane } from '../../src/application/service/rig-parts'
import { Cable, CableSocket, Meter } from '../../src/application/service/instruments'
import {
  Capacitor,
  Capacitors,
  CoolingFan,
  CopperWinding,
  Fastener,
  ReturnSwitch,
  WireBank,
} from '../../src/application/service/hardware'
import { FanArc } from '../../src/application/service/fan-arc'
import { CrystalCreature } from '../../src/application/service/crystal-creature'
import { ResonantStone } from '../../src/application/service/resonant-stone'
import { resonator, rig } from '../../src/application/service/service-classes'
import { Bay, controls } from './fixture'

export default { title: 'SHIBA II/Settings/Hardware' } satisfies Meta
function part(children: ReactNode, play?: StoryObj['play']): StoryObj {
  return {
    render: () => (
      <Bay>
        <div className={rig}>{children}</div>
      </Bay>
    ),
    play,
  }
}
export const BackplaneLit = part(<Backplane active />)
export const BackplaneDark = part(<Backplane active={false} />)
export const FastenerDetail = part(
  <div className="inset-0 grid place-items-center">
    <Fastener angle={39} />
  </div>
)
export const CoolingFanSpinning = part(<CoolingFan spinning />)
export const CoolingFanStopped = part(<CoolingFan spinning={false} />)
export const FanArcDischarge = part(
  <svg className="inset-1/4 size-1/2" viewBox="0 0 120 120">
    <circle cx="60" cy="60" r="55" fill="var(--ink)" />
    <FanArc />
  </svg>
)
export const CapacitorDetail = part(
  <div className="capacitors inset-[30%_45%] grid">
    <Capacitor rotation={20} />
  </div>
)
export const CapacitorsAssembly = part(<Capacitors />)
export const CopperWindingDetail = part(
  <div className="capacitors inset-[40%_45%] grid">
    <CopperWinding />
  </div>
)
export const WireBankConnections = part(
  <aside className="inset-[35%_15%_45%_60%] grid">
    <WireBank index={1} />
  </aside>
)
export const CableConnection = part(
  <div className="top-1/3 right-[15%] size-[5cqw]">
    <Cable width={1000} slot={0} active socketId="cpu" />
  </div>
)
export const CableSocketActive = part(
  <div className="inset-[40%]">
    <CableSocket active definePaint id="rom" />
  </div>
)
export const CableSocketInactive = part(
  <div className="inset-[40%]">
    <CableSocket active={false} definePaint id="rom" />
  </div>
)
export const MeterPositions = part(
  <aside className="inset-[15%] grid grid-cols-2 gap-[3cqw] [&>*]:relative">
    {[0, 1, 2, 3].map((index) => (
      <Meter key={index} index={index} />
    ))}
  </aside>
)
const returned = fn()
export const ReturnSwitchActive = part(<ReturnSwitch active onReturn={returned} />, async ({ canvasElement }) => {
  await controls(canvasElement).click('Return to desktop')
  await expect(returned).toHaveBeenCalledOnce()
})
export const ReturnSwitchInert = part(
  <ReturnSwitch active={false} onReturn={returned} />,
  async ({ canvasElement }) => {
    const key = controls(canvasElement).button('Return to desktop')
    key.focus()
    await expect(key).not.toHaveFocus()
    await expect(returned).not.toHaveBeenCalled()
  }
)
function crystal(stone: boolean, mode: 'awake' | 'paused' | 'off' | 'fallback' | 'reduced'): StoryObj {
  const props = { active: mode !== 'off' && mode !== 'paused', powered: mode !== 'off', paused: mode === 'paused' }
  const child = stone ? (
    <ResonantStone {...props} />
  ) : (
    <div className={resonator}>
      <CrystalCreature {...props} />
    </div>
  )
  return {
    ...part(child, async ({ canvasElement }) => {
      const wake = controls(canvasElement).button('Wake the crystal creature')
      const canvas = canvasElement.querySelector('canvas')!
      if (mode === 'fallback') {
        await waitFor(async () => {
          const loss = new Event('webglcontextlost', { cancelable: true })
          await fireEvent(canvas, loss)
          await expect(loss.defaultPrevented).toBe(true)
        })
        await expect(canvasElement.querySelector('svg image')).toBeInTheDocument()
      }
      if (!props.active) return void (await expect(wake).toHaveAttribute('inert'))
      wake.focus()
      await userEvent.keyboard('{Enter}')
      const capture = fn()
      wake.setPointerCapture = capture
      const pointer = { pointerId: 7, button: 0, isPrimary: true }
      try {
        await fireEvent.pointerDown(wake, { ...pointer, clientX: 30, clientY: 20 })
        await expect(capture).toHaveBeenCalledWith(7)
        await fireEvent.pointerMove(wake, { ...pointer, clientX: 20, clientY: 30 })
        await fireEvent.lostPointerCapture(wake, pointer)
      } finally {
        Reflect.deleteProperty(wake, 'setPointerCapture')
      }
      await expect(wake).toHaveFocus()
      if (mode === 'reduced') await expect(canvasElement.querySelector('video')!.paused).toBe(true)
    }),
    beforeEach: () => {
      const match = window.matchMedia
      const key = 'shiba.resonant-stone.v1'
      const saved = localStorage.getItem(key)
      if (mode === 'reduced')
        window.matchMedia = (query) => match.call(window, query.includes('prefers-reduced-motion') ? 'all' : query)
      return () => {
        window.matchMedia = match
        if (saved === null) localStorage.removeItem(key)
        else localStorage.setItem(key, saved)
      }
    },
  }
}
export const ResonantStonePowered = crystal(true, 'awake')
export const ResonantStonePaused = crystal(true, 'paused')
export const ResonantStoneOff = crystal(true, 'off')
export const CrystalCreatureAwake = crystal(false, 'awake')
export const CrystalCreaturePaused = crystal(false, 'paused')
export const CrystalCreatureReducedMotion = crystal(false, 'reduced')
export const CrystalCreatureFallback = crystal(false, 'fallback')
