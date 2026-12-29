import { isRoomId } from '../../../lib/identifiers'
import { BrowserHealth, type BrowserProblem } from './browser-health'
import { Session } from '../../../lib/session'
import type { QueryClient } from '@tanstack/react-query'
import { activeCall, roomList } from '../room-queries'
import type { Participant, RemoteAudioTrack, Room, Track } from 'livekit-client'
import type { ControlPadInput } from '../../browser/use-control-pad'
import { liveApi, LiveApiError } from '../live-api'

function isViewer(person: { identity: string }) {
  return isRoomId(person.identity)
}

type Phase = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'leaving'
type Device = 'camera' | 'microphone' | 'screen'
type BrowserCommand = 'idle' | 'starting' | 'awaiting-stream' | 'delayed' | 'stopping' | 'awaiting-departure'
type Snapshot = ReturnType<typeof readMedia> & { phase: Phase; error: string; browserCommand: BrowserCommand }

const initial: Snapshot = {
  phase: 'idle', error: '', browserCommand: 'idle',
  video: undefined, audio: [], cameras: [], camera: false, microphone: false, sharing: false, audioBlocked: false,
  browserAttempt: undefined, browserOnline: false, hasBrowserVideo: false, controlsBrowser: false, browserInputIdentity: undefined, browserInput: undefined,
}

export function browserControls({ browserCommand, browserOnline, controlsBrowser }: Snapshot) {
  const starting = browserCommand === 'starting' || browserCommand === 'awaiting-stream'
  const stopping = browserCommand === 'stopping' || browserCommand === 'awaiting-departure'
  const active = browserOnline || browserCommand !== 'idle'
  return { active, starting, stopping, canStop: browserOnline ? controlsBrowser : active, busy: browserCommand === 'starting' || stopping }
}

export function connectedStageStatus(state: Snapshot) {
  const { starting, stopping } = browserControls(state)
  if (stopping) return 'Stopping the shared browser…'
  if (state.browserOnline) return 'Waiting for a browser stream.'
  if (starting) return 'Starting the shared browser…'
  if (state.browserCommand === 'delayed') return 'Browser delayed. Wait or choose Stop Browser.'
  if (state.sharing) return 'Starting screen share…'
  return 'No browser running.'
}

function message(error: unknown, fallback: string) {
  return error instanceof LiveApiError ? error.message : fallback
}

const clipboardTopic = 'shiba.clipboard'
const editableFieldsTopic = 'shiba.editable-fields'
const maxClipboardPacketBytes = 15 * 1024
const decoder = new TextDecoder()

type EditableFields = { width: number; height: number; fields: [number, number, number, number][] }

function readMedia(room: Room, source: typeof Track.Source, browserPod?: string) {
  const me = room.localParticipant
  const { videoTrack: local } = me.getTrackPublication(source.ScreenShare) ?? {}
  const camera = (person: Participant) => {
    const publication = person.getTrackPublication(source.Camera)
    return {
      id: person.identity,
      name: person === me ? 'You' : person.name || person.identity,
      video: publication && !publication.isMuted ? publication.videoTrack : undefined,
    }
  }
  const cameras = [camera(me)]
  const audio: { id: string; track: RemoteAudioTrack; voice: boolean }[] = []
  let browser: string | undefined
  let browserVideo: Track | undefined
  let remoteScreen: Track | undefined
  for (const person of room.remoteParticipants.values()) {
    if (isViewer(person)) cameras.push(camera(person))
    if (!browser && person.identity.startsWith('browser-')) browser = person.identity
    for (const { isMuted, videoTrack, source: kind } of person.videoTrackPublications.values()) {
      if (isMuted || !videoTrack) continue
      if (person.identity === browser) browserVideo ??= videoTrack
      if (kind === source.ScreenShare && isViewer(person)) remoteScreen ??= videoTrack
    }
    let microphone: (typeof audio)[number] | undefined
    for (const { isMuted, audioTrack, trackSid, source: kind } of person.audioTrackPublications.values()) {
      if (!audioTrack || !('setVolume' in audioTrack)) continue
      const voice = isViewer(person) && kind === source.Microphone
      const input = { id: trackSid, track: audioTrack, voice }
      if (voice) microphone = isMuted ? undefined : input
      else if (!isMuted) audio.push(input)
    }
    if (microphone) audio.push(microphone)
  }
  const ownPod = 'browser-' + me.identity
  const legacy = browser && browser.length === 'browser-'.length + 36
  const controlsBrowser = Boolean(browser && me.identity &&
    (legacy ? browserPod === ownPod : browser.startsWith(ownPod + '-')))
  const attempt = controlsBrowser && browser?.slice(ownPod.length + 1)
  const browserInput = controlsBrowser && browserVideo ? room.remoteParticipants.get('input-' + browser) : undefined
  return {
    video: browserVideo ?? remoteScreen ?? local,
    audio, cameras, controlsBrowser,
    browserAttempt: attempt && isRoomId(attempt) ? attempt : undefined,
    browserOnline: Boolean(browser), hasBrowserVideo: Boolean(browserVideo),
    browserInput, browserInputIdentity: browserInput && browserInput.identity,
    camera: me.isCameraEnabled,
    microphone: me.isMicrophoneEnabled,
    sharing: Boolean(local),
    audioBlocked: !room.canPlaybackAudio,
  }
}

const encoder = new TextEncoder()
const sendError = 'Could not send input to the shared browser.'
const browserGone = 'The shared browser disconnected. Choose Start Browser to try again.'
const startBusy = 'Another browser operation is in progress. Try again shortly.'
const delayed = 'The shared browser is waiting for resources. You can wait or choose Stop Browser to cancel.'
const startupFailed = 'The shared browser did not connect. Try starting it again.'
const profileUnavailable = 'The browser couldn’t save to your profile, so it didn’t start. Try again later.'
const stillRunning = 'The browser is still running. If the picture does not return, choose Stop Browser, then Start Browser.'
const missingVideo = 'The shared browser has no video.'
const missingInput = 'Shared browser controls are unavailable.'
const restart = ' Stop the browser and start it again to retry.'
type Copy = { binding?: string; id: string; sender: string; finish: (text?: string, error?: string) => void }

export class BrowserCall extends Session<Snapshot> {
  private generation = 0
  private room?: Room
  private callId?: string
  private pendingAttempt?: string
  private admission?: Promise<Awaited<ReturnType<typeof liveApi.joinCall>> | undefined>
  private cancelRetry?: () => void
  private commandTimer?: ReturnType<typeof setTimeout>
  private startup?: { cancel: () => void; abort: () => void }
  private warningTimer?: ReturnType<typeof setTimeout>
  private browserWarning = ''
  private inputSession = 0
  private health?: BrowserHealth
  private clipboardCopy?: Copy
  private editableFields?: { binding?: string; sender: string; expires: number; snapshot: EditableFields }
  private changing = new Set<Device>()

  constructor(
    client: QueryClient,
    readonly roomId: string | null,
    private readonly playSound: (event: 'join' | 'leave') => void,
  ) { super(client, initial) }

  protected transition(next: Snapshot) {
    const waiting = next.browserOnline ? 'awaiting-stream' : 'awaiting-departure'
    if (next.browserCommand === waiting || (next.browserOnline && next.browserCommand === 'delayed')) next.browserCommand = 'idle'
    if (next.browserCommand === 'awaiting-departure' && this.state.browserAttempt &&
        next.browserAttempt !== this.state.browserAttempt) next.browserCommand = 'idle'
    if (next.browserOnline && [startupFailed, profileUnavailable, stillRunning, startBusy, delayed].includes(next.error)) next.error = ''
    if (next.browserInput !== this.state.browserInput || next.phase !== this.state.phase) {
      this.inputSession++
      this.editableFields = undefined
      if (this.clipboardCopy) this.clipboardCopy.finish()
      if (next.error === sendError) next.error = ''
    }
    if (this.startup && next.phase !== 'connected') this.startup.abort()
    if (this.roomId && this.callId && next.phase === 'connected' && (
      this.state.phase !== 'connected' || next.sharing !== this.state.sharing ||
      (next.controlsBrowser && next.hasBrowserVideo) !== (this.state.controlsBrowser && this.state.hasBrowserVideo)
    )) {
      void liveApi.screeningChanged(this.roomId, this.callId).catch(() => {})
    }
    this.watchBrowser(next)
    if (next.browserCommand === this.state.browserCommand) return
    if (this.startup) this.startup.cancel()
    this.startup = undefined
    clearTimeout(this.commandTimer)
    if (next.browserCommand === 'awaiting-stream' && this.roomId && this.callId)
      this.startup = this.checkStartup(this.roomId, this.callId)
    if (next.browserCommand === 'awaiting-departure') this.commandTimer = setTimeout(() => this.update({
      browserCommand: 'idle', error: 'The browser is still connected. Try stopping it again.',
    }), 30_000)
  }

  private checkStartup(roomId: string, callId: string) {
    let waiting = false
    const fail = (error = startupFailed) => this.update({ browserCommand: 'idle', error })
    this.commandTimer = setTimeout(() => {
      if (waiting) this.update({ browserCommand: 'delayed', error: '' })
      else fail()
    }, 180_000)
    let pending: AbortController | undefined
    let timeout: ReturnType<typeof setTimeout>
    const abort = () => {
      clearTimeout(timeout)
      if (pending) pending.abort()
      pending = undefined
    }
    const check = async () => {
      if (pending || this.state.phase !== 'connected') return
      const controller = new AbortController()
      pending = controller
      timeout = setTimeout(abort, 10_000)
      const status = await liveApi.browserStartup(roomId, callId, controller.signal).catch(() => null)
      if (pending !== controller) return
      clearTimeout(timeout)
      pending = undefined
      if (!status || status.callId !== callId) return
      waiting = Boolean(status.delayed)
      this.pendingAttempt ??= status.attempt
      if (status.terminal) fail(status.profileUnavailable ? profileUnavailable : startupFailed)
      else if (waiting && !this.state.error) this.update({ error: delayed })
      else if (!waiting && this.state.error === delayed) this.update({ error: '' })
    }
    const timers = [6, 18, 35, 55, 80, 105, 125, 155].map(seconds => setTimeout(check, seconds * 1000))
    return { abort, cancel() {
      timers.forEach(timer => clearTimeout(timer))
      abort()
    } }
  }

  private watchBrowser(next: Snapshot) {
    let warning = ''
    if (next.phase === 'connected' && next.browserCommand === 'idle') {
      if (next.browserOnline) {
        if (!next.hasBrowserVideo) warning = missingVideo + (next.controlsBrowser ? restart : '')
        else if (next.controlsBrowser && !next.browserInputIdentity) warning = missingInput + restart
      } else if (this.browserWarning === browserGone ||
        (this.state.controlsBrowser && this.state.phase === 'connected' && this.state.browserCommand === 'idle')) {
        warning = browserGone
      }
    }
    if (this.browserWarning === warning) return
    clearTimeout(this.warningTimer)
    if (next.error === this.browserWarning) next.error = ''
    this.browserWarning = warning
    if (!warning) return
    const lostInput = this.state.browserInputIdentity && warning === missingInput + restart
    if ((lostInput && this.health && this.health.warning === 'input') ||
      (warning.startsWith(missingVideo) && this.health && this.health.warning === 'video')) {
      next.error = warning
      return
    }
    const delay = warning === browserGone ? 3_000 : lostInput ? 6_000 : 25_000
    this.warningTimer = setTimeout(() => this.update({ error: warning }), delay)
  }

  watch() {
    if (!this.roomId) return
    const hide = (event?: PageTransitionEvent) => {
      if (event && event.persisted) return
      void this.disconnect('', true)
    }
    window.addEventListener('pagehide', hide)
    return () => {
      window.removeEventListener('pagehide', hide)
      hide()
    }
  }

  private async depart(id: string, callId: string, room?: Room, immediate = false) {
    const leaving = immediate ? liveApi.leaveCall(id, callId) : undefined
    try {
      if (leaving) await Promise.all([leaving, room && room.removeAllListeners().disconnect()])
      else {
        try {
          if (room) await room.removeAllListeners().disconnect()
        } finally {
          await liveApi.leaveCall(id, callId)
        }
      }
    } finally {
      await this.client.invalidateQueries({ queryKey: roomList.queryKey })
    }
  }

  leave = (error = '') => this.disconnect(error, false)

  private async disconnect(error: string, immediate: boolean) {
    if (!immediate && this.state.phase === 'leaving') return
    const generation = ++this.generation
    const { room, callId, roomId, admission } = this
    this.room = this.callId = undefined
    if (this.cancelRetry) this.cancelRetry()
    this.changing.clear()
    clearTimeout(this.commandTimer)
    if (this.clipboardCopy) this.clipboardCopy.finish()
    this.update(immediate ? initial : { ...initial, phase: 'leaving' })
    try {
      if (callId !== undefined && roomId) await this.depart(roomId, callId, room, immediate)
      else if (room) await room.removeAllListeners().disconnect()
      else if (admission) await admission
    } catch (cause) {
      error = message(cause, 'Could not confirm departure with the server.')
    }
    if (!immediate && generation === this.generation) this.update({ ...initial, error })
  }

  get connectedCallId() {
    return this.state.phase === 'connected' ? this.callId : undefined
  }

  connect = async (action?: 'start' | 'join', expectedCallId?: string) => {
    const { phase } = this.state
    const id = this.roomId
    if (action === 'start' && phase === 'connected') return this.startBrowser()
    if (!id || phase !== 'idle') return
    const generation = ++this.generation
    this.update({ error: '', phase: 'connecting' })
    try {
      const [sdk, existing] = await Promise.all([
        import('livekit-client'), action === 'start' ? null : liveApi.activeCall(id),
      ])
      if (generation !== this.generation) return
      if (expectedCallId && existing !== expectedCallId) {
        this.update({ phase: 'idle', error: 'This call invitation has expired.' })
        return
      }
      if (!existing && action === 'join') return this.ended(id, generation, '')
      const join = () => this.mutate(() => liveApi.joinCall(id))
      const request = existing ? join() : this.mutate(() => liveApi.startCall(id)).catch(error => {
        if (error instanceof LiveApiError && error.status === 409) return join()
        throw error
      })
      const admission = request.then(async credentials => {
        if (generation !== this.generation) {
          await this.depart(id, credentials.callId)
          return
        }
        if (expectedCallId && credentials.callId !== expectedCallId) {
          await this.depart(id, credentials.callId)
          if (generation === this.generation) this.update({ phase: 'idle', error: 'This call invitation has expired.' })
          return
        }
        this.callId = credentials.callId
        this.pendingAttempt = credentials.browserAttempt
        return credentials
      })
      this.admission = admission
      const credentials = await admission.finally(() => {
        if (this.admission === admission) this.admission = undefined
      })
      if (!credentials || generation !== this.generation) return
      const room = new sdk.Room({ adaptiveStream: true, dynacast: true, webAudioMix: true })
      this.room = room
      await this.attach(room, sdk, credentials)
      if (this.room !== room) return
      void this.media('microphone', true)
      void this.media('camera', true)
      void this.client.invalidateQueries({ queryKey: roomList.queryKey })
      if (room.localParticipant.identity && credentials.browserPod === 'browser-' + room.localParticipant.identity && !this.state.browserOnline)
        this.update({ browserCommand: 'awaiting-stream' })
      else if (action === 'start') await this.startBrowser()
    } catch (error) {
      if (generation !== this.generation) return
      if (action === 'join' && error instanceof LiveApiError && error.code === 'no_active_call') {
        return this.ended(id, generation, 'This screening has ended.')
      }
      await this.leave(message(error, this.callId
        ? 'Could not reach LiveKit. Check the public SFU address and ICE connectivity.'
        : 'Could not open the call. Check your connection and try again.'))
    }
  }

  private async ended(id: string, generation: number, error: string) {
    const { queryKey } = roomList
    const call = activeCall(id)
    await Promise.all([this.client.cancelQueries({ queryKey }), this.client.cancelQueries({ queryKey: call.queryKey })])
    if (generation !== this.generation) return
    this.client.setQueryData(call.queryKey, null)
    this.client.setQueryData(queryKey, rooms => rooms && rooms.map(room => room.id === id
      ? { ...room, screeningState: 'idle', screeningViewers: undefined, presenceUnavailable: false }
      : room))
    void this.client.invalidateQueries({ queryKey })
    this.update({ phase: 'idle', error })
  }

  private async attach(room: Room, sdk: typeof import('livekit-client'),
    { url, token, browserPod }: Awaited<ReturnType<typeof liveApi.joinCall>>) {
    const { RoomEvent: events, Track, DisconnectReason, ConnectionError, ConnectionErrorReason: reason } = sdk
    const refresh = (phase = this.state.phase) => {
      if (this.room === room) this.update({ phase, ...readMedia(room, Track.Source, browserPod) })
    }
    const sync = () => {
      if (this.state.phase !== 'reconnecting') refresh()
    }
    const connected = () => refresh('connected')
    const presence = (event: 'join' | 'leave') => (person: Participant) => {
      if (this.room !== room) return
      const replayed = event === 'join' && this.state.cameras.some(camera => camera.id === person.identity)
      sync()
      if (this.state.phase === 'connected' && isViewer(person) && !replayed) this.playSound(event)
    }
    const departed = presence('leave')
    for (const event of [events.TrackSubscribed, events.LocalTrackPublished, events.LocalTrackUnpublished,
      events.TrackMuted, events.TrackUnmuted, events.AudioPlaybackStatusChanged] as const) room.on(event, sync)
    room.on(events.TrackUnsubscribed, () => queueMicrotask(sync))
      .on(events.ParticipantConnected, presence('join'))
      .on(events.ParticipantDisconnected, person => queueMicrotask(() => departed(person)))
      .on(events.Reconnecting, () => this.room === room && this.update({ phase: 'reconnecting' }))
      .on(events.Reconnected, connected)
      .on(events.Disconnected, reason => {
        if (this.room !== room || this.state.phase === 'connecting') return
        if (reason === DisconnectReason.DUPLICATE_IDENTITY || reason === DisconnectReason.PARTICIPANT_REMOVED ||
          reason === DisconnectReason.ROOM_DELETED || reason === DisconnectReason.ROOM_CLOSED) {
          this.callId = undefined
          void this.client.invalidateQueries({ queryKey: roomList.queryKey })
        }
        void this.leave(reason === DisconnectReason.DUPLICATE_IDENTITY ? 'Call continued in another tab.' : 'The media connection closed.')
      })
      .on(events.DataReceived, (payload, participant, _kind, topic) => {
        if (this.room !== room || !participant || participant !== this.state.browserInput ||
          this.state.phase !== 'connected') return
        if (topic && topic.startsWith('shiba.health.')) {
          if (payload.byteLength <= 32 && this.health) this.health.receive(topic, decoder.decode(payload))
          return
        }
        if (topic === editableFieldsTopic) {
          this.receiveEditableFields(participant.identity, payload)
          return
        }
        const copy = this.clipboardCopy
        if (!copy || topic !== clipboardTopic || copy.binding !== this.inputBinding() ||
          participant.identity !== copy.sender || this.state.browserInputIdentity !== copy.sender ||
          payload.byteLength > maxClipboardPacketBytes) return
        try {
          const reply = JSON.parse(decoder.decode(payload))
          if (!reply || reply.id !== copy.id) return
          if (typeof reply.text === 'string') copy.finish(reply.text)
          else if (typeof reply.error === 'string') copy.finish(undefined, reply.error)
        } catch {}
      })
    try {
      await room.connect(url, token)
    } catch (error) {
      if (this.room !== room || !(error instanceof ConnectionError) ||
        ![reason.ServerUnreachable, reason.Timeout, reason.WebSocket, reason.InternalError].includes(error.reason)) throw error
      await new Promise<void>(resolve => {
        const resume = () => {
          clearTimeout(timer)
          this.cancelRetry = undefined
          resolve()
        }
        const timer = setTimeout(resume, 500)
        this.cancelRetry = resume
      })
      if (this.room !== room) return
      await room.connect(url, token)
    }
    connected()
  }

  browserProblem(): BrowserProblem {
    if (this.state.error === missingInput + restart) return 'input'
    if (this.state.error === missingVideo || this.state.error === missingVideo + restart) return 'video'
    return ''
  }

  watchBrowserHealth(video: HTMLVideoElement, notify: (problem: BrowserProblem) => void) {
    const room = this.room
    const sender = this.state.browserInputIdentity
    const health = new BrowserHealth(video, room && sender ? {
      topic: () => {
        if (this.room !== room || this.state.browserInputIdentity !== sender || this.state.phase !== 'connected') return
        const binding = this.inputBinding()
        return binding && binding.replace('shiba.input.', 'shiba.health.')
      },
      send: (topic, nonce) => {
        void room.localParticipant.publishData(encoder.encode(nonce), {
          topic, reliable: true, destinationIdentities: [sender],
        }).catch(() => {})
      },
    } : undefined, notify)
    this.health = health
    const stop = health.watch()
    return () => {
      stop()
      if (this.health === health) this.health = undefined
    }
  }

  watchEditableFields = (sender: string) => {
    const request = () => {
      if (!this.room || document.hidden ||
        this.state.phase !== 'connected' || this.state.browserInputIdentity !== sender) return
      void this.room.localParticipant.publishData(encoder.encode('{}'), {
        topic: editableFieldsTopic, reliable: false, destinationIdentities: [sender],
      }).catch(() => {})
    }
    request()
    const timer = window.setInterval(request, 650)
    return () => {
      window.clearInterval(timer)
      this.editableFields = undefined
    }
  }

  private receiveEditableFields(sender: string, payload: Uint8Array) {
    if (payload.byteLength > 4096) return
    try {
      const snapshot: EditableFields = JSON.parse(decoder.decode(payload))
      if (!Number.isInteger(snapshot.width) || snapshot.width < 1 ||
        !Number.isInteger(snapshot.height) || snapshot.height < 1 ||
        !Array.isArray(snapshot.fields) || snapshot.fields.length > 64 ||
        !snapshot.fields.every(rect => Array.isArray(rect) && rect.length === 4 && rect.every(Number.isInteger))) return
      this.editableFields = { binding: this.inputBinding(), sender, expires: performance.now() + 1400, snapshot }
    } catch {}
  }

  isEditableBrowserPoint({ x, y }: { x: number; y: number }) {
    const fields = this.editableFields
    if (!fields || fields.binding !== this.inputBinding() || this.state.phase !== 'connected' ||
      fields.sender !== this.state.browserInputIdentity || performance.now() >= fields.expires) return false
    const { width, height } = fields.snapshot
    const px = Math.round(x * (width - 1))
    const py = Math.round(y * (height - 1))
    return fields.snapshot.fields.some(([left, top, right, bottom]) => px >= left && px < right && py >= top && py < bottom)
  }

  private inputBinding() {
    const owner = this.room && this.room.localParticipant.sid
    const helper = this.state.browserInput && this.state.browserInput.sid
    return owner && helper ? `shiba.input.${owner}.${helper}` : undefined
  }

  sendBrowserInput = async (input: ControlPadInput) => {
    const { room } = this
    const { phase, browserInputIdentity: sender } = this.state
    const session = this.inputSession
    const topic = this.inputBinding()
    if (!room || phase !== 'connected' || !sender || browserControls(this.state).stopping) return
    if (input.type === 'scroll_normalized' || input.type === 'resize') this.editableFields = undefined
    const copy = input.type === 'clipboard_copy' ? this.beginCopy(room, sender) : undefined
    if (!copy && input.type === 'clipboard_copy') return
    const event = copy ? { type: input.type, data: { id: copy.id } } : input
    const expiresMs = this.health && this.health.input()
    const payload = encoder.encode(JSON.stringify(expiresMs ? { ...event, expiresMs } : event))
    if (input.type === 'clipboard_paste' && payload.byteLength > maxClipboardPacketBytes)
      return this.update({ error: 'This text is too large to paste into the shared browser (15 KiB per transfer).' })
    try {
      await room.localParticipant.publishData(payload, { ...(topic ? { topic } : {}), reliable: true, destinationIdentities: [sender] })
      if (!copy && this.inputSession === session && topic === this.inputBinding() && this.room === room && this.state.error === sendError) this.update({ error: '' })
    } catch {
      if (this.room !== room || this.inputSession !== session || topic !== this.inputBinding()) return
      if (copy && this.clipboardCopy === copy) copy.finish(undefined, 'Could not send copy to the shared browser.')
      if (!copy && this.state.phase === 'connected') this.update({ error: sendError })
    }
  }

  private beginCopy(room: Room, sender: string) {
    if (!navigator.clipboard || !navigator.clipboard.write || typeof ClipboardItem !== 'function') {
      this.update({ error: 'Clipboard copy requires a browser that supports clipboard access on HTTPS or localhost.' })
      return
    }
    if (this.clipboardCopy) this.clipboardCopy.finish()
    this.update({ error: '' })
    const id = crypto.randomUUID()
    let phase: 'waiting' | 'received' | 'cancelled' = 'waiting'
    const contents = new Promise<Blob>((resolve, reject) => {
      const timeout = window.setTimeout(() => finish(undefined, 'The shared browser did not respond to copy.'), 2500)
      const finish = (text?: string, error?: string) => {
        if (phase !== 'waiting') return
        phase = text === undefined ? 'cancelled' : 'received'
        window.clearTimeout(timeout)
        if (text !== undefined) resolve(new Blob([text], { type: 'text/plain' }))
        else reject(new Error(error ?? ''))
        if (error && this.clipboardCopy && this.clipboardCopy.binding === this.inputBinding()) this.update({ error })
      }
      this.clipboardCopy = { binding: this.inputBinding(), id, sender, finish }
    })
    const pending = this.clipboardCopy!
    void contents.catch(() => {})
    void navigator.clipboard.write([new ClipboardItem({ 'text/plain': contents })]).catch(() => {
      if (this.room !== room || this.clipboardCopy !== pending || pending.binding !== this.inputBinding() || phase === 'cancelled') return
      pending.finish()
      this.update({ error: 'Could not write to your clipboard. Check your browser permissions.' })
    }).finally(() => {
      if (this.clipboardCopy === pending) this.clipboardCopy = undefined
    })
    return pending
  }

  canRetryBrowser() {
    const { phase, error, browserOnline, browserCommand } = this.state
    return phase === 'connected' && !browserOnline && browserCommand === 'idle' &&
      [startupFailed, profileUnavailable, browserGone, startBusy].includes(error)
  }

  startBrowser = () => this.changeBrowser('start')
  stopBrowser = () => this.changeBrowser('stop')

  private async changeBrowser(action: 'start' | 'stop') {
    const { room, roomId, callId, state } = this
    if (!room || !roomId || !callId || state.phase !== 'connected') return
    const { busy, active, canStop } = browserControls(state)
    const start = action === 'start'
    if (busy || (start ? active : !canStop)) return
    const recovering = this.browserWarning === browserGone
    const attempt = state.browserOnline ? state.browserAttempt : this.pendingAttempt
    this.update({ browserCommand: start ? 'starting' : 'stopping', error: '' })
    try {
      if (start) {
        this.pendingAttempt = undefined
        const launched = await this.mutate(() => liveApi.startBrowser(roomId, callId))
        if (this.room === room) this.pendingAttempt = launched
      } else {
        await this.mutate(() => liveApi.stopBrowser(roomId, callId, attempt))
      }
    } catch (cause) {
      const exists = start && cause instanceof LiveApiError && cause.code === 'browser_exists'
      if (this.room !== room) return
      if (!start && cause instanceof LiveApiError && cause.code === 'browser_changed')
        return this.update({ browserCommand: 'idle', error: cause.message })
      if (exists && recovering && !this.state.browserOnline)
        return this.update({ browserCommand: 'awaiting-stream', error: stillRunning })
      if (!exists) {
        const busy = cause instanceof LiveApiError && cause.code === 'browser_busy'
        const retry = start ? startBusy : 'Another operation is in progress. Try Stop Browser again shortly.'
        return this.update({
          browserCommand: this.state.browserOnline ? 'idle' : state.browserCommand,
          error: busy ? retry : message(cause, 'Could not ' + action + ' the browser.'),
        })
      }
    }
    if (this.room !== room) return
    // The previous worker may have left and been replaced before Stop returned.
    const replaced = !start && attempt && this.state.browserOnline && this.state.browserAttempt !== attempt
    this.update({ browserCommand: start ? 'awaiting-stream' : replaced ? 'idle' : 'awaiting-departure' })
  }

  enableAudio = () => this.media('audio')
  toggleDevice = (device: Device) => this.media(device)

  private async media(device: Device | 'audio', enabled?: boolean) {
    const { room, state, changing } = this
    if (!room) return
    const me = room.localParticipant
    if (device !== 'audio') {
      if (state.phase !== 'connected' || changing.has(device)) return
      changing.add(device)
      this.update({ error: '' })
    }
    try {
      if (device === 'audio') return await room.startAudio()
      if (device === 'screen') {
        await me.setScreenShareEnabled(!state.sharing, { audio: true })
        return
      }
      if (device === 'camera') await me.setCameraEnabled(enabled ?? !me.isCameraEnabled)
      else await me.setMicrophoneEnabled(enabled ?? !me.isMicrophoneEnabled)
      if (this.room === room) this.update({ camera: me.isCameraEnabled, microphone: me.isMicrophoneEnabled })
    } catch (cause) {
      if (this.room !== room) return
      const error = device === 'audio' ? 'Could not play audio on this device.'
        : device !== 'screen' ? 'Could not change the ' + device + '. Check your device and permissions.'
        : cause instanceof Error && cause.name === 'NotAllowedError' ? 'Screen sharing was cancelled or denied.'
        : 'Screen sharing is unavailable in this browser.'
      this.update({ error })
    } finally {
      if (this.room === room && device !== 'audio') changing.delete(device)
    }
  }
}
