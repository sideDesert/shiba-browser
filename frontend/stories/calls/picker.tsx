import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '../../src/components/ui/button'
import { Session, type Options } from './session'
import { createPortal } from 'react-dom'
import { pickerStyle } from './picker-style'

export const layouts = ['Speaker', 'Filmstrip', 'Side by side'] as const
export type Layout = typeof layouts[number]

export function Compare(props: Options) {
  const [root, mount] = useState<ShadowRoot>()
  const nav = useRef<HTMLElement>(null)
  const [version, replay] = useState(0)
  const [current, select] = useState(() => {
    const i = Number(new URL(location.href).searchParams.get('v')) - 1
    return layouts[i] ? i : 0
  })
  function change(i: number) {
    select(i)
    replay(v => v + 1)
  }
  useLayoutEffect(() => {
    const url = new URL(location.href)
    url.searchParams.set('v', String(current + 1))
    history.replaceState(history.state, '', url)
    const el = nav.current
    if (!el) return
    const move = () => {
      const item = el.querySelector<HTMLElement>('[data-active]')!
      const highlight = el.firstElementChild as HTMLElement
      highlight.style.width = item.offsetWidth + 'px'
      highlight.style.transform = 'translateX(' + item.offsetLeft + 'px)'
    }
    move()
    const observer = new ResizeObserver(move)
    observer.observe(el)
    return () => observer.disconnect()
  }, [current, root])
  useEffect(() => {
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => nav.current && nav.current.setAttribute('data-ready', '')) })
    return () => cancelAnimationFrame(frame)
  }, [])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      const el = e.target as HTMLElement
      if (el.closest('input, textarea, select, [contenteditable=true]') || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return
      if (layouts[Number(e.key) - 1]) change(Number(e.key) - 1)
      else if (e.key === 'ArrowRight') change((current + 1) % layouts.length)
      else if (e.key === 'ArrowLeft') change((current + layouts.length - 1) % layouts.length)
      else if (e.key.toLowerCase() === 'r') change(current)
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [current])
  return <>
    <Session key={version} {...props} layout={layouts[current]} />
    <div ref={el => { if (el) mount(el.shadowRoot ?? el.attachShadow({ mode: 'open' })) }} />
    {root && createPortal(<><style>{pickerStyle}</style><nav ref={nav} className="proto-picker" data-position="top" aria-label="Prototype variants">
      <span className="proto-picker-highlight" aria-hidden />
      {layouts.map((name, i) => <Button key={name} variant="unstyled" className="proto-picker-item"
        data-active={current === i ? '' : undefined} aria-current={current === i || undefined}
        onClick={() => change(i)}>{name}</Button>)}
      <span className="proto-picker-divider" aria-hidden />
      <Button variant="unstyled" className="proto-picker-item proto-picker-replay"
        aria-label="Replay animation (R)" onClick={() => change(current)}>↻</Button>
    </nav></>, root)}
  </>
}
