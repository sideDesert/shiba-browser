import { Button } from '../../components/ui/button'
import { useEffect, useLayoutEffect, useRef } from 'react'
import './prototype-picker.css'

type PickerProps = {
  names: string[]
  index: number
  onSelect: (index: number) => void
  onReplay?: () => void
}

export function PrototypePicker({ names, index, onSelect, onReplay }: PickerProps) {
  const picker = useRef<HTMLElement>(null)
  const highlight = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const nav = picker.current
    const marker = highlight.current
    if (!nav || !marker) return
    const active = nav.querySelector<HTMLElement>('[aria-current="true"]')
    if (!active) return
    const measure = () => {
      marker.style.width = active.offsetWidth + 'px'
      marker.style.transform = 'translateX(' + active.offsetLeft + 'px)'
    }
    measure()
    if (nav.contains(document.activeElement)) active.focus({ preventScroll: true })
    const observer = new ResizeObserver(measure)
    observer.observe(nav)
    return () => observer.disconnect()
  }, [index])

  useEffect(() => {
    const nav = picker.current
    if (!nav) return
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => nav.setAttribute('data-ready', ''))
    })
    return () => cancelAnimationFrame(frame)
  }, [])

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
      const target = event.target
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, [role="dialog"], [role="menu"], [role="menubar"]'))) return
      const number = Number(event.key)
      if (Number.isInteger(number) && number >= 1 && number <= names.length) onSelect(number - 1)
      else if (event.key === 'ArrowRight') onSelect((index + 1) % names.length)
      else if (event.key === 'ArrowLeft') onSelect((index + names.length - 1) % names.length)
      else if (event.key.toLowerCase() === 'r' && onReplay) onReplay()
      else return
      event.preventDefault()
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [names, index, onSelect, onReplay])

  return <nav ref={picker} className="proto-picker" aria-label="Prototype variants">
    <span ref={highlight} className="proto-picker-highlight" aria-hidden="true" />
    {names.map((name, i) => <Button variant="unstyled" size="compact" type="button" key={name} className="proto-picker-item"
      data-active={i === index ? '' : undefined} aria-current={i === index ? 'true' : undefined}
      onClick={() => onSelect(i)}>{name}</Button>)}
  </nav>
}
