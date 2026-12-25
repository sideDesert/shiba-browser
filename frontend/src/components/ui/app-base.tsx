import { useRef, type ComponentProps, type ReactNode } from 'react'
import { useHardwareSound } from '../../shared/audio/use-sound'
import { Toggle, ToggleIcon } from './toggle'
import start from '../../shared/audio/hex-classic/start.pcm'
import stop from '../../shared/audio/hex-classic/stop.pcm'

const appBaseClasses = `app-base relative grid place-items-stretch grid-rows-1 grid-cols-1 w-[63px] h-auto min-w-0 min-h-0
  max-w-full aspect-square p-0 border-0 rounded-[18%] [background:var(--screen-bezel)] text-(--hardware-ivory)
  cursor-pointer touch-manipulation select-none data-[size=bay]:w-full data-[size=bay]:self-center
  focus-visible:[outline:1px_solid_var(--hardware-ivory)] focus-visible:outline-offset-1
  forced-colors:focus-visible:[outline:2px_solid_Highlight] disabled:cursor-default
  disabled:[filter:grayscale(1)_brightness(.55)] [&:not(:disabled):hover_.app-face]:[filter:brightness(1.12)]
  [&:not(:disabled):active_.app-face]:opacity-40`

const appFaceClasses = `app-face grid-rows-1 grid-cols-1 grid place-items-center relative overflow-hidden rounded-[inherit]
  pointer-events-none`

const openApp = { stereoPcm16Planes: start, sampleRate: 44100 }
const minimizeApp = { stereoPcm16Planes: stop, sampleRate: 44100 }

type AppBaseProps = Pick<ComponentProps<typeof Toggle>, 'pressed' | 'defaultPressed' | 'onPressedChange' | 'disabled'> & {
  size?: 'bay'
  label: string
  running?: boolean
  children?: ReactNode
}

export function AppBase({ label, size, running, children, onPressedChange, ...props }: AppBaseProps) {
  const play = useHardwareSound()
  const face = useRef<HTMLSpanElement>(null)
  return <Toggle className={appBaseClasses} data-size={size} aria-label={label} data-running={running}
    aria-description={running === undefined ? undefined : running ? 'Running' : 'Closed'} {...props}
    onPressedChange={(pressed, details) => {
      if (onPressedChange) onPressedChange(pressed, details)
      if (details.canceled) return
      play(pressed ? openApp : minimizeApp)
      if (face.current && !matchMedia('(prefers-reduced-motion: reduce)').matches)
        face.current.animate([{ opacity: .4 }, { opacity: 1 }], { duration: 135, easing: 'ease-out' })
    }}>
    <ToggleIcon className={appFaceClasses} ref={face}>{children}</ToggleIcon>
  </Toggle>
}
