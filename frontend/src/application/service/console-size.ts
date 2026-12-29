import { observeSize } from '../../lib/observe-size'

export function watchConsoleViewport(room: HTMLElement, viewport: VisualViewport) {
  let width = window.innerWidth
  let restingHeight = window.innerHeight
  function fit() {
    const { innerWidth, innerHeight } = window
    const field = document.activeElement
    const editing = field && room.contains(field) && field.matches('.browser-rail-keys textarea, .aq-float input, .aq-compose input')
    if (width !== innerWidth || !editing) {
      width = innerWidth
      restingHeight = innerHeight
    }
    const height = editing ? Math.min(innerHeight, viewport.height) : innerHeight
    if (!editing || Math.max(restingHeight, innerHeight) - height <= 120 || Math.abs(viewport.scale - 1) >= 0.01) {
      room.removeAttribute('data-occluded')
      return
    }
    const top = viewport.offsetTop
    room.style.setProperty('--visible-height', height + 'px')
    room.style.setProperty('--visible-top', top + 'px')
    room.toggleAttribute('data-occluded', true)
  }
  fit()
  room.addEventListener('focusin', fit)
  window.addEventListener('resize', fit)
  viewport.addEventListener('resize', fit)
  viewport.addEventListener('scroll', fit)
  return () => {
    room.removeEventListener('focusin', fit)
    window.removeEventListener('resize', fit)
    viewport.removeEventListener('resize', fit)
    viewport.removeEventListener('scroll', fit)
    room.removeAttribute('data-occluded')
    room.style.removeProperty('--visible-height')
    room.style.removeProperty('--visible-top')
  }
}

export function watchDockPosition(front: HTMLElement) {
  function fitDock() {
    const height = front.clientHeight
    const position = height < 360 && front.clientWidth > height ? 'Right' : 'Bottom'
    if (front.dataset.position !== position) front.dataset.position = position
  }
  fitDock()
  return observeSize(fitDock, front)
}
