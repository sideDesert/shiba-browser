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

export function watchLoungeDock(front: HTMLElement, adaptDock: boolean, radio: boolean) {
  function fitDock() {
    if (!adaptDock) return
    const height = front.clientHeight
    const position = height < 360 && front.clientWidth > height ? 'Right' : 'Bottom'
    if (front.dataset.position !== position) front.dataset.position = position
  }
  fitDock()
  if (radio) return observeSize(fitDock, front)
  const screen = front.querySelector<HTMLElement>('.aqua-window')
  const stage = screen && screen.parentElement
  if (!screen || !stage) return

  let frame = 0
  const reset = () => {
    front.removeAttribute('data-over-dock')
    front.style.removeProperty('--dock-x')
    front.style.removeProperty('--dock-y')
  }
  const follow = () => {
    frame = 0
    if (!screen.hasAttribute('data-positioned') || screen.dataset.zoom === 'true') return reset()
    const height = stage.clientHeight
    const bottom = screen.offsetTop + screen.offsetHeight
    const x = screen.offsetLeft + (screen.offsetWidth - stage.clientWidth) / 2
    front.toggleAttribute('data-over-dock', bottom > height)
    front.style.setProperty('--dock-x', x + 'px')
    front.style.setProperty('--dock-y', (bottom + height * .02 - height) + 'px')
  }
  const finishDrag = (event: PointerEvent) => {
    const handle = event.target instanceof Element && event.target.closest('.window-grip, .window-move')
    if (!handle || handle.parentElement !== screen) return
    cancelAnimationFrame(frame)
    follow()
    const dock = front.querySelector('.desktop-dock > .os-tooltip-host')
    if (!dock) return
    for (const animation of dock.getAnimations()) {
      if (animation instanceof CSSTransition && animation.transitionProperty === 'translate') animation.finish()
    }
  }
  screen.addEventListener('lostpointercapture', finishDrag)
  const position = new MutationObserver(() => {
    if (!frame) frame = requestAnimationFrame(follow)
  })
  position.observe(screen, { attributes: true, attributeFilter: ['style', 'data-zoom', 'data-positioned'] })
  const stopObserving = observeSize(entries => {
    cancelAnimationFrame(frame)
    if (entries.some(entry => entry.target === front)) fitDock()
    follow()
  }, front, stage, screen)
  return () => {
    cancelAnimationFrame(frame)
    screen.removeEventListener('lostpointercapture', finishDrag)
    position.disconnect()
    stopObserving()
    reset()
  }
}
