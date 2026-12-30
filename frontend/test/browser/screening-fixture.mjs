export const fixture = `
  import '/src/styles.css'
  import { createElement as h, useLayoutEffect } from 'react'
  import { createRoot } from 'react-dom/client'
  import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
  import { Frame } from '/src/application/lounge/aqua/frame.tsx'
  import { aqua } from '/src/application/lounge/aqua/styles.ts'
  import { useLiveScreening } from '/src/application/lounge/aqua/live-screening.tsx'
  import { BrowserCall } from '/src/features/rooms/media/browser-call.ts'

  const full = location.pathname === '/screening.html'
  const Console = full && (await import('/src/application/service/service.tsx')).Console
  const LiveChat = full && (await import('/src/application/lounge/aqua/live-chat.tsx')).LiveChat
  const drafts = new Map()
  if (full) {
    const { liveApi } = await import('/src/features/rooms/live-api.ts')
    liveApi.subscribe = () => () => {}
    liveApi.history = async () => [{ id:'1', userId:'maya', author:'Maya', content:'Ready for the movie?', createdAt:'2026-01-01T00:00:00Z' }]
  }
  window.inputs = []
  window.sizes = []
  if (full) BrowserCall.prototype.isEditableBrowserPoint = ({ y }) => Math.abs(y - 0.5) < 0.05
  window.mediaVolume = null
  window.leaves = 0
  BrowserCall.prototype.watch = function () {
    window.changeCall = changes => this.update(changes)
    window.attachedVideos = new Set()
    const video = {
      attach(el) {
        window.attachedVideos.add(el)
        el.attachments = (el.attachments || 0) + 1
        Object.defineProperties(el, {
          paused: { configurable: true, value: false }, readyState: { configurable: true, value: 4 },
          videoWidth: { configurable: true, value: 1920 }, videoHeight: { configurable: true, value: 1080 }
        })
      },
      detach(el) { window.attachedVideos.delete(el) },
    }
    const cameras = [{ id: 'local', name: 'You', video }, { id: 'maya', name: 'Maya', video }]
    window.setMayaCamera = enabled => {
      cameras[1].video = enabled ? video : undefined
      this.update({ cameras: [...cameras] })
    }
    if (full) {
      cameras.push(...Array.from({length: 6}, (_, i) => ({ id: 'guest' + i, name: 'Guest ' + i, video })))
      cameras[1].name = 'Maya with a long display name'
    }
    this.sendBrowserInput = event => event.type === 'resize' ? sizes.push(event.data) : inputs.push(event)
    this.toggleDevice = device => {
      const state = this.getSnapshot()
      const enabled = !state[device]
      if (device === 'camera') cameras[0].video = enabled ? video : undefined
      this.update({ [device]: enabled, cameras: [...cameras] })
    }
    this.stopBrowser = () => this.update({ video: undefined, hasBrowserVideo: false, browserOnline: false, browserInputIdentity: undefined })
    this.update({ phase: 'connected', video, hasBrowserVideo: true, browserOnline: true, controlsBrowser: location.search !== '?viewer', browserInputIdentity: location.search === '?viewer' ? undefined : 'input-browser-test',
      cameras, camera: true, microphone: true,
      audio: [{ id: 'test-audio', track: { attach() {}, detach() {}, setVolume: level => { window.mediaVolume = level } } }] })
  }
  window.screeningCommits = 0
  function Session() {
    useLayoutEffect(() => { window.screeningCommits++ })
    const { screen, watching, dock, overlay } = useLiveScreening({
      room: { id: 'test', name: full ? 'Friday movie night with a very long room name' : 'Test', role: 'member' },
      onStart() {}, onLeave() { window.leaves++ }
    })
    if (full) return h('div', { 'data-lounge-theme':'dark' }, h(Console, {
      initiallyPowered:true, initialApp:'Lounge', loungeDock:dock,
      lounge:h(Frame, { watching, overlay, screen:screen(h(LiveChat, { source:'group:test', userId:'local', drafts })) }, null)
    }))
    return h('div', { className:'sv-front' },
      h('div', { className:aqua.aquaWindow, style:{ height:'70dvh', containerType:'size' } },
        h(Frame, { watching, overlay, screen:screen('Live chat') }, 'Lobby')), dock)
  }
  createRoot(document.querySelector('main')).render(h(QueryClientProvider, { client: new QueryClient() }, h(Session)))
`
