import { callMedia } from '../../src/features/rooms/media/call-media'
import { BrowserCall } from '../../src/features/rooms/media/browser-call'
import { createQueryClient } from '../../src/lib/query'
import { Key } from '../../src/components/ui/aqua-key'
import { useState } from 'react'
import type { StoryObj } from '@storybook/react-vite'
import { expect, fn, waitFor, fireEvent } from 'storybook/test'
import * as Call from '../../src/application/lounge/aqua/live-screening'
import * as VideoDock from '../../src/application/lounge/camera-dock'
import { Frame as Housing, TheatreLayout as Theatre } from '../../src/application/lounge/aqua/frame'
import { FloatingScreening as Float } from '../../src/application/lounge/floating-screening'
import { Speaker as SpeakerTile } from '../../src/application/lounge/speaker'
import { MobileKeyboard as Keyboard } from '../../src/features/browser/mobile-keyboard'
import { ControlPad as Pad } from '../../src/features/browser/controlpad'
import { Audio as Sound, Video as Picture } from '../../src/features/rooms/media/tracks'
import { BrowserPreview } from '../application-preview'
import { participants } from './cameras'
import { theme } from './fixture'
import { HardwareVolume } from '../../src/shared/audio/use-sound'
import clip from '../../src/features/welcome/spring.mp4'

export default {
  title: 'SHIBA II/Lounge/Screening',
  ...theme,
  decorators: [
    ...theme.decorators,
    (Story: React.ComponentType) => (
      <HardwareVolume.Provider value={0}>
        <div
          data-drag-surface
          className="sv-front aqua-window h-dvh relative grid place-items-center bg-(--lounge-video) text-(--lounge-video-ink) [container-type:size]"
        >
          <Story />
        </div>
      </HardwareVolume.Provider>
    ),
  ],
}
type Play = NonNullable<StoryObj['play']>
function DeviceControls({ connected = true }: { connected?: boolean }) {
  const [devices, set] = useState({ microphone: false, camera: false, screen: false })
  const [blocked, block] = useState(true)
  const [invite, open] = useState(false)
  return (
    <div className="flex flex-wrap gap-2">
      <Call.CallControls
        connected={connected}
        microphone={devices.microphone}
        camera={devices.camera}
        sharing={devices.screen}
        browserActive={false}
        audioBlocked={blocked}
        toggleDevice={(key) => set((d) => ({ ...d, [key]: !d[key] }))}
        enableAudio={() => block(false)}
        invite={() => open(true)}
      />
      {invite && <output>Invite to call</output>}
    </div>
  )
}
function device(before: string, after: string): StoryObj {
  return {
    render: () => <DeviceControls />,
    play: async ({ canvas, userEvent }) => {
      await userEvent.click(canvas.getByLabelText(before))
      await expect(canvas.getByLabelText(after)).toHaveAttribute('aria-pressed', 'true')
    },
  }
}
export const Microphone = device('Unmute mic', 'Mute mic')
export const CameraToggle = device('Turn camera on', 'Turn camera off')
export const ShareTab = device('Share tab', 'Stop sharing')
export const EnableAudio: StoryObj = {
  render: () => <DeviceControls />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Enable audio'))
    await expect(canvas.queryByLabelText('Enable audio')).toBeNull()
  },
}
export const CallControls: StoryObj = {
  render: () => <DeviceControls />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Invite to call'))
    await expect(canvas.getByRole('status')).toHaveTextContent('Invite to call')
  },
}
export const Connecting: StoryObj = {
  render: () => <DeviceControls connected={false} />,
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText('Unmute mic')).toBeDisabled()
  },
}
const leave = fn()
export const CallButton: StoryObj = {
  render: () => (
    <VideoDock.CallButton tone="danger" label="Leave call" onClick={leave}>
      ×
    </VideoDock.CallButton>
  ),
  play: async ({ canvas, userEvent }) => {
    leave.mockClear()
    await userEvent.click(canvas.getByLabelText('Leave call'))
    await expect(leave).toHaveBeenCalledOnce()
  },
}
function Dock({ reconnecting = false, empty = false }) {
  const [open, setOpen] = useState(true)
  const view = VideoDock.useCameraView(open)
  return (
    <VideoDock.CameraDock
      view={view}
      open={open}
      participants={empty ? [] : participants}
      status={reconnecting ? 'Reconnecting…' : undefined}
      leave={() => setOpen(false)}
      controls={<DeviceControls connected={!reconnecting} />}
    />
  )
}
const revealControls: Play = async ({ canvas, userEvent }) => {
  const show = canvas.queryByRole('button', { name: 'Show call controls' })
  if (show) await userEvent.click(show)
  await expect(canvas.getByRole('button', { name: 'Leave call' })).toBeEnabled()
}
export const CameraDock: StoryObj = {
  render: () => <Dock />,
  play: async context => {
    await revealControls(context)
    const { canvas, userEvent } = context
    const size = canvas.getByLabelText('Resize participant panel from right')
    const dock = canvas.getByLabelText('Participants')
    const width = dock.firstElementChild!.getBoundingClientRect().width
    size.focus()
    await userEvent.keyboard('{ArrowLeft}')
    await waitFor(() => expect(dock.firstElementChild!.getBoundingClientRect().width).toBeLessThan(width))
  },
}
export const Reconnecting: StoryObj = {
  render: () => <Dock reconnecting empty />,
  play: async context => {
    await revealControls(context)
    const { canvas, userEvent } = context
    await expect(canvas.getByText('Reconnecting…')).toBeVisible()
    await userEvent.click(canvas.getByLabelText('Leave call'))
    await waitFor(() => expect(canvas.queryByLabelText('Participants')).toBeNull())
  },
}
export const PendingCamera = () => <Dock empty />
function Tile({ covered = false }: { covered?: boolean }) {
  const [pinned, pin] = useState(false)
  const [visible, show] = useState(true)
  return (
    <VideoDock.Camera
      person={participants[0]}
      pinned={pinned}
      visible={visible}
      pending={false}
      covered={covered}
      pin={() => pin(!pinned)}
      toggle={() => show(!visible)}
    />
  )
}
export const Camera: StoryObj = {
  render: () => (
    <ul className="camera-dock w-56">
      <Tile />
    </ul>
  ),
  play: async ({ canvas, userEvent }) => {
    canvas.getByLabelText('Pin Maya').focus()
    await userEvent.click(canvas.getByLabelText('Pin Maya'))
    await expect(canvas.getByLabelText('Unpin Maya')).toHaveAttribute('aria-pressed', 'true')
    canvas.getByLabelText('Hide Maya video').focus()
    await userEvent.click(canvas.getByLabelText('Hide Maya video'))
    await expect(canvas.getByLabelText('Show Maya video')).toBeEnabled()
  },
}
export const CoveredCamera: StoryObj = {
  render: () => (
    <ul className="camera-dock w-56">
      <Tile covered />
    </ul>
  ),
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(canvasElement.querySelector('video')).toBeNull()
    canvas.getByLabelText('Hide Maya video').focus()
    await userEvent.keyboard('{Enter}')
    await expect(canvas.getByLabelText('Show Maya video')).toBeEnabled()
  },
}
export const Speaker: StoryObj = {
  render: () => (
    <SpeakerTile detached>
      <Tile />
    </SpeakerTile>
  ),
  play: async ({ canvas, userEvent }) => {
    const tile = canvas.getByLabelText('Participant video')
    const width = tile.style.width
    await userEvent.dblClick(tile.querySelector('ul')!)
    await expect(tile.style.width).not.toBe(width)
  },
}
export const BrowserLoading: StoryObj = {
  render: () => <Call.BrowserLoading />,
  play: async ({ canvas }) => {
    const status = canvas.getByRole('status')
    await expect(status).toHaveTextContent('Starting the shared browser…')
    await expect(status).toBeVisible()
    await expect(status.querySelectorAll('ellipse')).toHaveLength(4)
  },
}
function Player({ waiting = false }) {
  const [fullscreen, set] = useState(false)
  return (
    <div className="size-full">
      <Housing watching>
        <Theatre
          playing
          title="Film Club"
          fullscreen={fullscreen}
          stage={waiting ? <Call.BrowserLoading /> : <BrowserPreview />}
          controls={<Call.Fullscreen fullscreen={fullscreen} setFullscreen={set} />}
        >
          Meet at seven
        </Theatre>
      </Housing>
    </div>
  )
}
const chat: Play = async ({ canvas, userEvent }) => {
  const open = canvas.getByLabelText('Room chat')
  await userEvent.click(open)
  await expect(open).toHaveAttribute('aria-pressed', 'true')
}
export const Frame: StoryObj = { render: () => <Player waiting />, play: chat }
export const TheatreLayout: StoryObj = { render: () => <Player />, play: chat }
export const FloatingChat: StoryObj = {
  render: () => <Player />,
  play: async (ctx) => {
    await chat(ctx)
    await ctx.userEvent.click(ctx.canvas.getByLabelText('Close room chat'))
    await expect(ctx.canvas.getByLabelText('Room chat')).toHaveAttribute('aria-pressed', 'false')
  },
}
export const Fullscreen: StoryObj = {
  render: () => <Player />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Expand browser stream'))
    await userEvent.click(await canvas.findByLabelText('Video options'))
    await userEvent.click(canvas.getByLabelText('Exit fullscreen'))
    await waitFor(() => expect(canvas.getByLabelText('Expand browser stream')).toBeEnabled())
  },
}
const restore = fn()
export const FloatingScreening: StoryObj = {
  render: () => (
    <Float restore={restore} title="Film Club">
      <BrowserPreview />
    </Float>
  ),
  play: async ({ canvas, userEvent }) => {
    restore.mockClear()
    await userEvent.click(canvas.getByLabelText('Return to screening'))
    await expect(restore).toHaveBeenCalledOnce()
  },
}
const call = new BrowserCall(createQueryClient(), null, fn())
export const Session: StoryObj = {
  render: () => (
    <Call.Session call={call}>
      <Player />
    </Call.Session>
  ),
  play: async (ctx) => {
    await waitFor(() => expect(callMedia.has(call.getSnapshot)).toBe(true))
    await chat(ctx)
  },
}
const send = fn()
export const MobileKeyboard: StoryObj = {
  render: () => (
    <div className="[&_.browser-rail-keys]:flex!">
      <Keyboard send={send} />
    </div>
  ),
  play: async ({ canvas }) => {
    send.mockClear()
    const field = canvas.getByLabelText('Shared browser keyboard')
    field.focus()
    await fireEvent.input(field, { target: { value: 's' } })
    await expect(send).toHaveBeenCalledWith({ type: 'key_press', data: { key: 's', mod: [] } })
  },
}
export const ControlPad: StoryObj = {
  render: () => (
    <Pad aspectRatio={1.6} onInput={send}>
      <BrowserPreview />
    </Pad>
  ),
  play: async ({ canvas, userEvent }) => {
    const pad = canvas.getByRole('group')
    pad.focus()
    send.mockClear()
    await waitFor(async () => {
      await userEvent.keyboard('{Escape}')
      await expect(send).toHaveBeenCalledWith({ type: 'key_press', data: { key: 'Escape', mod: [] } })
    })
  },
}
export const DisconnectedPad = () => (
  <Pad aspectRatio={null}>
    <Call.BrowserLoading />
  </Pad>
)
const track = {
  attach: (element: HTMLMediaElement) => {
    if (element instanceof HTMLVideoElement) element.src = clip
  },
  detach: (element: HTMLMediaElement) => element.removeAttribute('src'),
  setVolume: fn(),
}
export const Video: StoryObj = {
  render: () => (
    <Picture label="Shared video" track={track as unknown as React.ComponentProps<typeof Picture>['track']} />
  ),
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByLabelText('Shared video')).toHaveAttribute('src', clip))
  },
}
export const Audio: StoryObj = {
  render: () => (
    <div>
      <Sound track={track as unknown as React.ComponentProps<typeof Sound>['track']} />
      <output>Remote audio · muted</output>
    </div>
  ),
  play: async () => {
    await expect(track.setVolume).toHaveBeenCalledWith(0)
  },
}
function mediaTrack() {
  return { attach: fn(track.attach), detach: fn(track.detach), setVolume: fn() }
}
const first = mediaTrack(),
  second = mediaTrack()
function Tracks() {
  const [current, set] = useState<typeof first | null>(first)
  return (
    <div>
      {current && (
        <>
          <Picture label="Stream" track={current as unknown as React.ComponentProps<typeof Picture>['track']} />
          <Sound track={current as unknown as React.ComponentProps<typeof Sound>['track']} />
        </>
      )}
      <Key onClick={() => set(second)}>Replace</Key>
      <Key onClick={() => set(null)}>Remove</Key>
    </div>
  )
}
export const ReplaceTracks: StoryObj = {
  render: () => <Tracks />,
  play: async ({ canvas, userEvent, canvasElement }) => {
    const video = canvas.getByLabelText('Stream')
    const audio = canvasElement.querySelector('audio')!
    await waitFor(() => expect(first.attach).toHaveBeenCalledWith(audio))
    first.detach.mockClear()
    second.attach.mockClear()
    second.detach.mockClear()
    await userEvent.click(canvas.getByText('Replace'))
    for (const el of [video, audio]) {
      await expect(first.detach).toHaveBeenCalledWith(el)
      await expect(second.attach).toHaveBeenCalledWith(el)
    }
    await userEvent.click(canvas.getByText('Remove'))
    for (const el of [video, audio]) {
      await expect(second.detach).toHaveBeenCalledWith(el)
      await expect(el).not.toBeInTheDocument()
    }
  },
}
