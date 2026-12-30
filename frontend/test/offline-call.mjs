import { DisconnectReason, RoomEvent } from 'livekit-client'
import { createServer } from 'vite'

export async function offlineCall(t) {
  const vite = await createServer({
    configFile: false, ssr: { noExternal: ['livekit-client'] },
    server: { middlewareMode: true, ws: false, watch: null },
    plugins: [{
      name: 'offline-room', enforce: 'pre',
      resolveId: id => id === 'livekit-client' ? '\0offline-room' : null,
      load: id => id === '\0offline-room' ? `
        import { EventEmitter } from 'node:events'
        export { ConnectionError, ConnectionErrorReason } from '${import.meta.resolve('livekit-client')}'
        export const RoomEvent = ${JSON.stringify(RoomEvent)}
        export const DisconnectReason = ${JSON.stringify(DisconnectReason)}
        export const Track = { Source: { Microphone: 'microphone', Camera: 'camera', ScreenShare: 'screen_share', ScreenShareAudio: 'screen_share_audio' } }
        let serial = 0
        function capture(source) {
          const kind = source === 'camera' || source === 'screen_share' ? 'video' : 'audio'
          return { source, kind, stop() { this.stopped = true } }
        }
        export class Room extends EventEmitter {
          constructor(options) { super(); this.options = options }
          canPlaybackAudio = true
          remoteParticipants = new Map()
          localParticipant = {
            identity: 'alice', trackPublications: new Map(),
            getTrackPublication(source) { return [...this.trackPublications.values()].find(pub => pub.source === source) },
            async createTracks({ video }) { return video ? [capture('camera')] : [] },
            async createScreenTracks({ audio }) { return [capture('screen_share'), audio && capture('screen_share_audio')].filter(Boolean) },
            publishTrack: async track => {
              const me = this.localParticipant
              const pub = { trackSid: 'TR_' + ++serial, source: track.source, track, [track.kind + 'Track']: track }
              me.trackPublications.set(pub.trackSid, pub)
              if (track.source === 'camera') me.isCameraEnabled = true
              this.emit(RoomEvent.LocalTrackPublished, pub)
              return pub
            },
            unpublishTrack: async track => {
              const me = this.localParticipant
              const pub = [...me.trackPublications.values()].find(pub => pub.track === track)
              if (!pub) return
              me.trackPublications.delete(pub.trackSid)
              track.stop()
              this.emit(RoomEvent.LocalTrackUnpublished, pub)
              return pub
            },
            async setCameraEnabled(enabled) { this.isCameraEnabled = enabled },
            async setMicrophoneEnabled(enabled) {
              if (enabled && !this.getTrackPublication('microphone')) {
                const track = capture('microphone')
                this.trackPublications.set('TR_mic', { track, source: track.source })
              }
              this.isMicrophoneEnabled = enabled
            },
          }
          async connect() {}
          async disconnect() {}
          async dispose() { await this.disconnect() }
        }
      ` : null,
    }],
  })
  t.after(() => vite.close())
  const { BrowserCall, connectedStageStatus } = await vite.ssrLoadModule('/src/features/rooms/media/browser-call.ts')
  const { liveApi, LiveApiError } = await vite.ssrLoadModule('/src/features/rooms/live-api.ts')
  const { createQueryClient } = await vite.ssrLoadModule('/src/lib/query.ts')
  const { Room, ConnectionError } = await vite.ssrLoadModule('\0offline-room')
  return { BrowserCall, connectedStageStatus, liveApi, LiveApiError, createQueryClient, Room, ConnectionError }
}
