import './screening-layout.css'
import type { ComponentProps, ReactNode } from 'react'
import { AddIcon, MaximizeIcon, MicrophoneIcon, MicrophoneOffIcon, MinimizeIcon, MinusIcon, VideocameraIcon, VideocameraOffIcon } from '@solar-icons/react/linear'
import { Avatar } from '../../../components/ui/avatar'
import { IconTooltipButton } from '../../../components/ui/icon-tooltip-button'

type Devices = {
  camera: boolean
  microphone: boolean
  microphoneLabel: string
  disabled?: boolean
  onToggleCamera: () => void
  onToggleMicrophone: () => void
}

type ParticipantTileProps = ComponentProps<'article'> & {
  name: string
  featured: boolean
  minimized: boolean
  media?: ReactNode
  initials?: string
  avatarSize?: ComponentProps<typeof Avatar>['size']
  status?: ReactNode
  devices?: Devices
  extraAction?: ReactNode
  deviceIconSize: number
  resizeIconSize: number
  onToggleFeatured: () => void
  onToggleMinimized: () => void
}

export function ParticipantTile({
  name, featured, minimized, media, initials, avatarSize = 'initials', status, devices, extraAction, deviceIconSize, resizeIconSize,
  onToggleFeatured, onToggleMinimized, className, ...article
}: ParticipantTileProps) {
  const Camera = devices && devices.camera ? VideocameraIcon : VideocameraOffIcon
  const Mic = devices && devices.microphone ? MicrophoneIcon : MicrophoneOffIcon
  const Resize = featured ? MinimizeIcon : MaximizeIcon
  const Collapse = minimized ? AddIcon : MinusIcon
  return <article {...article} className={className ? 'participant-tile ' + className : 'participant-tile'} aria-label={name}
    data-local={devices ? true : undefined} data-featured={featured || undefined} data-minimized={minimized || undefined}>
    {!minimized && (media ?? <Avatar size={avatarSize} className="participant-initials" name={name} initials={initials} />)}
    <span className="participant-name">{name}{status}</span>
    <div className="participant-actions">
      {extraAction}
      {devices && <>
        <IconTooltipButton size="mobile-touch" disabled={devices.disabled} aria-label={devices.microphoneLabel} onClick={devices.onToggleMicrophone}>
          <Mic size={deviceIconSize} aria-hidden="true" />
        </IconTooltipButton>
        <IconTooltipButton size="mobile-touch" disabled={devices.disabled} aria-label={devices.camera ? 'Turn camera off' : 'Turn camera on'} onClick={devices.onToggleCamera}>
          <Camera size={deviceIconSize} aria-hidden="true" />
        </IconTooltipButton>
      </>}
      {!minimized && <IconTooltipButton size="mobile-touch" aria-label={(featured ? 'Reduce ' : 'Enlarge ') + name + ' video'} onClick={onToggleFeatured}>
        <Resize size={resizeIconSize} aria-hidden="true" />
      </IconTooltipButton>}
      <IconTooltipButton size="mobile-touch" aria-label={(minimized ? 'Restore ' : 'Minimize ') + name + ' video'} onClick={event => {
        const button = event.currentTarget
        onToggleMinimized()
        if (event.detail === 0) requestAnimationFrame(() => button.focus())
      }}>
        <Collapse size={resizeIconSize} aria-hidden="true" />
      </IconTooltipButton>
    </div>
  </article>
}
