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
        export const Track = { Source: { Microphone: 'microphone', Camera: 'camera', ScreenShare: 'screen_share' } }
        export class Room extends EventEmitter {
          constructor(options) { super(); this.options = options }
          canPlaybackAudio = true
          remoteParticipants = new Map()
          localParticipant = {
            identity: 'alice', trackPublications: new Map(), getTrackPublication() {},
            async setCameraEnabled(enabled) { this.isCameraEnabled = enabled },
            async setMicrophoneEnabled(enabled) { this.isMicrophoneEnabled = enabled },
          }
          async connect() {}
          async disconnect() {}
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
