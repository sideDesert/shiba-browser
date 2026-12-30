import { useSyncExternalStore } from 'react'
import type { BrowserCall } from '../../../features/rooms/media/browser-call'
import { Audio } from '../../../features/rooms/media/tracks'
import type { useCameraView } from '../camera-dock'
import { Mixer, MoreControls, useMix, type CallMenu } from './audio-mixer'
import { Key } from './parts'
import { Sheet, SheetSection } from './sheets'

type CameraView = ReturnType<typeof useCameraView>

export function CallPlayback({ call, view, menu, open, fullscreen }: {
  call: BrowserCall
  view: CameraView
  menu?: CallMenu
  open: (menu?: CallMenu) => void
  fullscreen: boolean
}) {
  const { audio, cameras } = useSyncExternalStore(call.subscribe, call.getSnapshot, call.getSnapshot)
  const mix = useMix(audio.filter(input => input.voice && input.speaking).map(input => input.participantId))
  return <>
    {audio.map(({ id, track, voice, participantId }) =>
      <Audio key={id} track={track} gain={voice ? mix.voice(participantId) : mix.cinema} />)}
    {menu && <div className="absolute inset-0 z-5">
      <Sheet title={menu} close={() => open()} back={fullscreen || menu === 'More controls' ? undefined : () => open('More controls')}>
        {menu === 'More controls' ? <MoreControls open={open} />
          : menu === 'Audio mixer' ? <Mixer people={cameras.slice(1)} mix={mix} />
          : <SheetSection title="Keep on screen">
            {cameras.map(({ id, name }, index) => {
              const pinned = view.pinned === id
              const hidden = view.hidden.includes(id)
              return <div key={id} className="flex min-w-0 items-center gap-(--space-4)">
                <span className="min-w-0 flex-1 truncate" title={name}>{name}</span>
                <Key size="compact" primary={pinned || undefined} aria-pressed={pinned}
                  aria-label={(pinned ? 'Unpin ' : 'Pin ') + name} onClick={() => view.pin(id)}>
                  {pinned ? 'Unpin' : 'Pin'}
                </Key>
                {index > 0 && <Key size="compact" aria-label={(hidden ? 'Show ' : 'Hide ') + name + ' video'}
                  onClick={() => view.toggle(id)}>{hidden ? 'Show' : 'Hide'}</Key>}
              </div>
            })}
          </SheetSection>}
      </Sheet>
    </div>}
  </>
}
