import { useLayoutEffect, useState, type ReactNode } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { createQueryClient } from '../../src/lib/query'
import { connectPreview } from '../application-data'
import { aqua } from '../../src/application/lounge/aqua/styles'
import { loungeTheme, loungeControls } from './theme-controls'
import type { Decorator } from '@storybook/react-vite'
import { HardwareVolume } from '../../src/shared/audio/use-sound'

export const theme = { args: { dark: true }, argTypes: loungeControls, decorators: [loungeTheme] }
export const panel: Decorator = (Story) => (
  <div className="aqua-window h-dvh" data-window-variant="tomoshibi">
    <div className={aqua.unit}>
      <div className={aqua.case + ' grid place-items-center'}>
        <div className="shiba-faceplate w-[min(96%,56rem)] [container:aqua_/_inline-size] max-h-[90dvh] overflow-auto grid gap-3 p-4 rounded-(--radius-relative-65)">
          <Story />
        </div>
      </div>
    </div>
  </div>
)
export const parts = { ...theme, decorators: [panel, loungeTheme] }

export function Preview({
  children,
  fail,
  many,
}: {
  many?: boolean
  children: (threads: Map<string, string>) => ReactNode
  fail?: string
}) {
  const [client] = useState(createQueryClient)
  const [data, set] = useState<Map<string, string>>()
  useLayoutEffect(() => {
    const threads = new Map<string, string>()
    const disconnect = connectPreview(threads, many ? 'many' : undefined)
    const original = window.fetch
    if (fail)
      window.fetch = async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : String(input), location.href)
        if (url.searchParams.get('action') !== fail) return original(input, init)
        if (fail === 'send') await new Promise((resolve) => setTimeout(resolve, 350))
        return Response.json({ message: 'Preview offline' }, { status: 400 })
      }
    set(threads)
    return () => {
      client.clear()
      disconnect()
    }
  }, [client, fail, many])
  return (
    <HardwareVolume.Provider value={0}>
      <QueryClientProvider client={client}>{data && children(data)}</QueryClientProvider>
    </HardwareVolume.Provider>
  )
}
