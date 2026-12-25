import { useEffect, useEffectEvent, useRef } from 'react'

export function useDialWheel(index: number, select: (next: number) => void) {
  const lastWheel = useRef(-Infinity)
  return ({ deltaY, timeStamp }: React.WheelEvent) => {
    if (Math.abs(deltaY) < 1 || timeStamp - lastWheel.current < 150) return
    lastWheel.current = timeStamp
    select(index + Math.sign(deltaY))
  }
}

const interactive = 'button:enabled, input:not([type=file]):enabled, a[href]'
const fields = '[data-field] button[data-current], .picture-actions button'

function direction(key: string) {
  if (key === 'ArrowDown' || key === 'ArrowRight') return 1
  if (key === 'ArrowUp' || key === 'ArrowLeft') return -1
  return 0
}

function cycle(items: HTMLElement[], index: number, step: number) {
  return items[(index + step + items.length) % items.length]
}

export function useSettingsKeys(change: (field: string, step: number) => void, back: () => void, nested: boolean) {
  const root = useRef<HTMLDivElement>(null)
  const keydown = useEffectEvent((event: KeyboardEvent) => {
    const screen = root.current
    const { target, key } = event
    if (!screen || screen.closest('[inert], [hidden]') || !(target instanceof HTMLElement)) return
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return
    const dial = target.closest('.selector')
    const idle = target === document.body || target === document.documentElement
    const rig = screen.closest('.rig')
    if (!idle && !screen.contains(target) && !(dial && rig && rig.contains(dial))) return

    function consume() {
      event.preventDefault()
      event.stopPropagation()
    }
    function focus(next: HTMLElement | null | undefined) {
      if (!next) return
      consume()
      next.focus({ preventScroll: true })
      next.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
    if (key === 'Escape' && nested) {
      consume()
      return back()
    }
    const step = direction(key)
    if (!step && key !== 'Enter') return
    const horizontal = key === 'ArrowRight' || key === 'ArrowLeft'
    const tab = screen.querySelector<HTMLElement>('[role=tab][aria-selected=true]')
    const panel = screen.querySelector<HTMLElement>('.settings-panel:not([hidden])')
    if (!panel || !tab) return
    const backButton = screen.querySelector<HTMLElement>('footer button')
    const first = panel.querySelector<HTMLElement>('[data-current=true]') ?? panel.querySelector<HTMLElement>(interactive)
    if (idle || dial || target.closest('[role=tab]')) {
      if (!horizontal) return focus(step < 0 ? backButton ?? tab : first)
      if (!idle && !dial) return
      const tabs = Array.from(screen.querySelectorAll<HTMLElement>('[role=tab]'))
      const next = cycle(tabs, tabs.indexOf(tab), step)
      focus(next)
      return next.click()
    }

    if (key === 'Enter') {
      if (!(target instanceof HTMLInputElement)) return
      const save = panel.querySelector<HTMLButtonElement>('.account-feedback button:enabled')
      if (save) {
        event.preventDefault()
        return save.click()
      }
    }
    if (horizontal && (target instanceof HTMLInputElement || target.closest('.manual-pager'))) return
    const field = target.closest<HTMLElement>('[data-field]')
    const current = field ? field.querySelector<HTMLElement>('[data-current]') : target
    if (horizontal && field) {
      if (!current) consume()
      change(field.dataset.field!, step)
      return focus(current)
    }
    const items = Array.from(panel.querySelectorAll<HTMLElement>(panel.querySelector('[data-field]') ? fields : interactive))
    if (target === backButton) return focus(step < 0 ? items.at(-1) : tab)
    const index = current ? items.indexOf(current) : -1
    if (index < 0) return
    const gallery = panel.querySelector('.settings-gallery')
    if (gallery && target.closest('.picture-actions') && key === 'ArrowDown') return focus(first)
    const inGrid = gallery && gallery.contains(target)
    const next = index + (step || 1) * (inGrid && !horizontal ? 2 : 1)
    if (inGrid && key === 'ArrowUp' && !gallery.contains(items[next])) return focus(panel.querySelector('.picture-actions button'))
    focus(items[next] ?? (next < 0 ? tab : backButton ?? tab))
  })
  useEffect(() => {
    const listen = (event: KeyboardEvent) => keydown(event)
    window.addEventListener('keydown', listen, true)
    return () => window.removeEventListener('keydown', listen, true)
  }, [])
  return root
}

export function moveBetweenControls(event: React.KeyboardEvent<HTMLElement>) {
  const { target, key } = event
  const step = direction(key)
  if (!step || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return
  if (!(target instanceof HTMLElement) || !target.matches('button')) return
  const group = target.closest('.desktop-dock, .action-bank, .desk-window-title, .extended-glyph-screen')
  if (!group) return
  if (target.ariaExpanded === 'true' && key === 'ArrowDown') {
    const drawer = document.getElementById(target.getAttribute('aria-controls') ?? '')
    const first = drawer && drawer.querySelector<HTMLElement>('button:enabled')
    if (first) {
      event.preventDefault()
      return first.focus()
    }
  }
  const buttons = Array.from(group.querySelectorAll<HTMLElement>('button:enabled:not([tabindex="-1"])'))
    .filter(node => !node.closest('[inert], [hidden]'))
  const index = buttons.indexOf(target)
  if (index < 0) return
  event.preventDefault()
  cycle(buttons, index, step).focus()
}
