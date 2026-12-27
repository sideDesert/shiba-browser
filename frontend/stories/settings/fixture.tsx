import { type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { StoryObj } from '@storybook/react-vite'
import { expect, fireEvent, userEvent, within } from 'storybook/test'
import { delMany } from 'idb-keyval'
import { HardwareVolume } from '../../src/shared/audio/use-sound'
import { GlyphScreen } from '../../src/components/ui/glyph-screen'
import { rig, settingsStudy, svRoom, tubeFrame } from '../../src/application/service/service-classes'
import { SettingsScreen } from '../../src/application/service/settings-screen'
import { useSettings } from '../../src/application/service/use-settings'
import type { AccountSource } from '../../src/application/service/account-preview'

export const prefix = 'shiba.storybook.settings.'
export async function resetSettings() {
  sessionStorage.removeItem(prefix + 'appearance')
  await delMany(['wallpaper', 'upload', 'fit'].map((key) => prefix + key))
}

export function Bay({ children }: { children: ReactNode }) {
  return (
    <HardwareVolume.Provider value={0}>
      <main className={svRoom} data-open="true">
        <div className="sv-back service-bay absolute inset-0 flex">{children}</div>
      </main>
    </HardwareVolume.Provider>
  )
}

export function Tube({
  children,
  source,
  tab = 0,
  section,
  inert = false,
  playback,
  onLogout,
}: {
  children?: ReactNode
  source?: AccountSource
  tab?: number
  section?: number
  inert?: boolean
  playback?: 'available' | 'unavailable'
  onLogout?: () => void
}) {
  const state = useSettings(source, prefix)
  const [client] = useState(() => new QueryClient())
  const root = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    state.selectSection(section ?? 0)
    state.navigate(section === undefined ? 'sections' : tab === 3 && section === 1 ? 'performance' : 'detail', tab)
  }, [tab, section])

  useLayoutEffect(() => {
    const audio = root.current && root.current.querySelector('audio')
    if (!audio || !playback) return
    let paused = true
    Object.defineProperty(audio, 'paused', { configurable: true, get: () => paused })
    audio.play = async () => {
      if (playback === 'unavailable') throw new Error('Playback blocked')
      paused = false
      audio.dispatchEvent(new Event('playing'))
    }
    audio.pause = () => {
      paused = true
      audio.dispatchEvent(new Event('pause'))
    }
  }, [playback, state.index, state.page])

  return (
    <QueryClientProvider client={client}>
      <main
        ref={root}
        className={svRoom + ' ' + settingsStudy}
        onSubmitCapture={(event) => {
          event.preventDefault()
          event.stopPropagation()
          if (onLogout) onLogout()
        }}
      >
        <div
          className={rig}
          data-finish={state.settings.value('chassis finish')}
          data-colour={state.settings.value('display colour')}
          style={state.settings.hardware}
        >
          <div className={tubeFrame}>
            {children ? (
              <div className="tube-glass grid min-h-0">
                <GlyphScreen density="fine">
                  <div className="tube-content absolute inset-[10%] grid place-content-center gap-[2cqw] text-(--amber)">
                    {children}
                  </div>
                </GlyphScreen>
              </div>
            ) : (
              <HardwareVolume.Provider value={playback ? 50 : 0}>
                <SettingsScreen state={state} inert={inert} />
              </HardwareVolume.Provider>
            )}
          </div>
        </div>
      </main>
    </QueryClientProvider>
  )
}

export function screen(props: React.ComponentProps<typeof Tube>, play: NonNullable<StoryObj['play']>): StoryObj {
  return {
    render: () => (
      <HardwareVolume.Provider value={0}>
        <Tube {...props} />
      </HardwareVolume.Provider>
    ),
    play,
  }
}

export function controls(root: HTMLElement) {
  const view = within(root)
  const button = (name: string) => view.getByRole('button', { name })
  const click = (name: string) => userEvent.click(button(name))
  const tab = (name: string) => view.getByRole('tab', { name })
  return { ...view, button, click, tab }
}

export async function upload(root: HTMLElement, label: string, size = 32) {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size / 2
  const context = canvas.getContext('2d')!
  context.fillStyle = 'white'
  context.fillRect(0, 0, size / 2, size / 2)
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((value) => resolve(value!)))
  await fireEvent.change(within(root).getByLabelText(label), {
    target: { files: [new File([blob], 'picture.png', { type: 'image/png' })] },
  })
  await expect(blob.size).toBeGreaterThan(0)
}
