import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { expect, userEvent } from 'storybook/test'
import { Pattern, Speaker } from '../../src/application/service/system-panel'
import { createPerformanceCheck } from '../../src/application/service/performance-check'
import { PerformancePanel } from '../../src/application/service/settings-performance'
import { controls, resetSettings, screen, Tube } from './fixture'

export default {
  title: 'SHIBA II/Settings/System',
  beforeEach: async () => {
    await resetSettings()
    const values = new Map([
      ['shiba.sound.dial', 'on'],
      ['shiba.sound.startup', 'on'],
      ['shiba.sound.all', 'on'],
    ])
    const { getItem, setItem } = Storage.prototype
    Storage.prototype.getItem = function (key) {
      return this === localStorage && values.has(key) ? values.get(key)! : getItem.call(this, key)
    }
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage && values.has(key)) values.set(key, value)
      else setItem.call(this, key, value)
    }
    return () => {
      Storage.prototype.getItem = getItem
      Storage.prototype.setItem = setItem
    }
  },
} satisfies Meta
const system = { tab: 3 }
export const SystemPanel = screen(system, async ({ canvasElement }) => {
  const { button, click } = controls(canvasElement)
  for (const key of ['Startup chime', 'Dial clicks']) {
    await click(key)
    await expect(button(key)).toHaveAttribute('aria-pressed', 'false')
    await click(key)
    await expect(button(key)).toHaveAttribute('aria-pressed', 'true')
  }
})
function toggle(key: string) {
  return screen(system, async ({ canvasElement }) => {
    const { click, button } = controls(canvasElement)
    await click(key)
    await expect(button(key)).toHaveAttribute('aria-pressed', 'false')
  })
}
export const StartupChime = toggle('Startup chime')
export const DialClicks = toggle('Dial clicks')
export const SettingsSpeaker = {
  render: () => (
    <Tube>
      <Speaker />
    </Tube>
  ),
}
function listen(status: string, playback?: 'available' | 'unavailable') {
  return screen({ ...system, playback }, async ({ canvasElement }) => {
    const { click, findByText } = controls(canvasElement)
    await click('Play chime')
    if (status === 'HIBARI / SHIBA II') await click('Stop chime')
    await expect(await findByText(status)).toBeInTheDocument()
  })
}
export const Playing = listen('PLAYING', 'available')
export const StopChime = listen('HIBARI / SHIBA II', 'available')
export const Muted = listen('MUTED')
export const Unavailable = listen('UNAVAILABLE', 'unavailable')
export const DisplayTest = screen(system, async ({ canvasElement }) => {
  const { click, button } = controls(canvasElement)
  await click('Display test')
  for (const key of ['Odd rows', 'Even rows', 'All dots']) {
    await click(key)
    await expect(button(key)).toHaveAttribute('aria-pressed', 'true')
  }
  await click('Back')
  await expect(button('Display test')).toBeVisible()
})
function pattern(index: number) {
  return {
    render: () => (
      <Tube>
        <svg className="w-[65cqw]" viewBox="0 0 120 64">
          <Pattern index={index} />
        </svg>
      </Tube>
    ),
  }
}
export const PatternAllDots = pattern(0)
export const PatternOddRows = pattern(1)
export const PatternEvenRows = pattern(2)
export const Performance = screen(system, async ({ canvasElement }) => {
  const { click, button } = controls(canvasElement)
  await click('Performance')
  await expect(button('Start check')).toBeEnabled()
  await click('Back')
  await expect(button('Performance')).toBeVisible()
})

type Stage = 'ready' | 'loading' | 'cancel' | 'running' | 'failed' | 'summary' | 'copy' | 'blocked' | 'clear'
function Check({ stage }: { stage: Stage }) {
  const [check] = useState(() =>
    createPerformanceCheck(async () => {
      if (stage === 'failed') throw new Error('Offline')
      if (stage === 'loading' || stage === 'cancel') return new Promise<never>(() => {})
      return {
        samplePerformance: (done) => ({
          finish: () => done(['SAMPLE 1250 MS', 'MAX INPUT 8 MS']),
          cancel: () => {},
        }),
      }
    })
  )
  return (
    <Tube>
      <PerformancePanel check={check} panel={null} />
    </Tube>
  )
}
function performanceStory(stage: Stage): StoryObj {
  return {
    render: () => <Check stage={stage} />,
    play: async ({ canvasElement }) => {
      const { button, click, findByRole, findByText } = controls(canvasElement)
      if (stage === 'ready') return void (await expect(button('Start check')).toBeEnabled())
      await click('Start check')
      if (stage === 'loading') return void (await expect(button('Cancel')).toBeEnabled())
      if (stage === 'cancel') {
        await click('Cancel')
        return void (await expect(button('Start check')).toBeEnabled())
      }
      if (stage === 'failed') return void (await expect(await findByText('CHECK UNAVAILABLE')).toBeInTheDocument())
      const stop = await findByRole('button', { name: 'Stop check' })
      if (stage === 'running') return void (await expect(stop).toBeEnabled())
      await userEvent.click(stop)
      await expect(await findByText('SAMPLE 1250 MS')).toBeInTheDocument()
      if (stage === 'clear') {
        await click('Clear')
        await expect(button('Start check')).toBeEnabled()
      }
      if (stage === 'copy' || stage === 'blocked') {
        const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
        let copied = ''
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: {
            writeText: async (text: string) => {
              if (stage === 'blocked') throw new Error('Denied')
              copied = text
            },
          },
        })
        try {
          await click('Copy summary')
          await expect(await findByText(stage === 'copy' ? 'SUMMARY COPIED' : 'COPY UNAVAILABLE')).toBeInTheDocument()
          if (stage === 'copy') await expect(copied).toBe('SAMPLE 1250 MS\nMAX INPUT 8 MS')
        } finally {
          if (original) Object.defineProperty(navigator, 'clipboard', original)
          else Reflect.deleteProperty(navigator, 'clipboard')
        }
      }
    },
  }
}
export const PerformancePanelReady = performanceStory('ready')
export const LoadingCheck = performanceStory('loading')
export const CancelCheck = performanceStory('cancel')
export const Running = performanceStory('running')
export const CheckUnavailable = performanceStory('failed')
export const Summary = performanceStory('summary')
export const CopySummary = performanceStory('copy')
export const CopyUnavailable = performanceStory('blocked')
export const Clear = performanceStory('clear')
