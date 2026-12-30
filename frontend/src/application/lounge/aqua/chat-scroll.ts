import { createStickToBottom, type StickToBottom } from '@ui-sdk/core'
import { observeSize } from '../../../lib/observe-size'

function firstVisible(log: HTMLElement) {
  const top = log.scrollTop
  const rows = log.children as HTMLCollectionOf<HTMLElement>
  let start = 0
  let end = rows.length
  while (start < end) {
    const index = Math.floor((start + end) / 2)
    const row = rows[index]
    if (row.offsetTop + row.offsetHeight <= top + 1) start = index + 1
    else end = index
  }
  const row = rows[start]
  if (row) return { row, offset: top - row.offsetTop }
}

export function createChatScroll(): StickToBottom {
  const follow = createStickToBottom()
  let anchor: ReturnType<typeof firstVisible>
  return {
    ...follow,
    scrollToBottom(options) {
      anchor = undefined
      follow.scrollToBottom(options)
    },
    connect(log) {
      const disconnect = follow.connect(log)
      let width = log.clientWidth
      let height = log.clientHeight
      let restored: number | undefined
      let frame = 0
      function clearResize() {
        cancelAnimationFrame(frame)
        frame = 0
      }
      function resizing() {
        if (!frame) frame = requestAnimationFrame(clearResize)
      }
      function remember() {
        if (!height || width !== log.clientWidth || height !== log.clientHeight || (anchor && restored === log.scrollTop)) return
        if (frame) return restore()
        restored = undefined
        const { atBottom, following } = follow.get()
        if (atBottom && !following && log.scrollHeight - height - log.scrollTop <= 1) follow.scrollToBottom()
        anchor = follow.get().following ? undefined : firstVisible(log)
      }
      function restore() {
        if (anchor && log.contains(anchor.row)) {
          const { row, offset } = anchor
          log.scrollTop = row.offsetTop + Math.min(offset, row.offsetHeight - 2)
          restored = log.scrollTop
        } else if (!follow.get().following || log.scrollHeight - height - log.scrollTop > 1) {
          follow.scrollToBottom()
        }
      }
      window.addEventListener('resize', resizing)
      log.addEventListener('scroll', remember)
      const intent = ['wheel', 'touchmove', 'pointerdown', 'keydown']
      for (const type of intent) log.addEventListener(type, clearResize, { passive: true })
      const stop = observeSize(() => {
        if (width === log.clientWidth && height === log.clientHeight) return
        width = log.clientWidth
        height = log.clientHeight
        if (width && height) restore()
      }, log)
      return () => {
        stop()
        clearResize()
        window.removeEventListener('resize', resizing)
        for (const type of intent) log.removeEventListener(type, clearResize)
        log.removeEventListener('scroll', remember)
        disconnect()
        anchor = undefined
      }
    },
  }
}
