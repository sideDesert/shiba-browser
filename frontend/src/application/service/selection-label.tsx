import type { ComponentProps, ReactNode } from 'react'
import { AltArrowLeftIcon, AltArrowRightIcon } from '@solar-icons/react/linear'
import { tubeMenu } from './service-classes'
import { Button } from '../../components/ui/button'
import { GlyphText } from '../../components/ui/glyph-text'

export function ServiceKey({ children, ...props }: Omit<ComponentProps<typeof Button>, 'variant' | 'size'>) {
  return <Button variant="unstyled" size="settings" {...props}>
    {typeof children === 'string' ? <GlyphText>{children}</GlyphText> : children}
  </Button>
}

export function Stepper({ field, change, children, current }: {
  field: string; change: (step: -1 | 1) => void; children: ReactNode; current?: boolean
}) {
  return <>
    <ServiceKey aria-label={'Previous ' + field} onClick={() => change(-1)}><AltArrowLeftIcon /></ServiceKey>
    {children}
    <ServiceKey data-current={current} aria-label={'Next ' + field} onClick={() => change(1)}><AltArrowRightIcon /></ServiceKey>
  </>
}

export function ServiceMenu({ title, children }: { title: string; children: ReactNode }) {
  return <section className={tubeMenu}>
    <h2><GlyphText>{title.toUpperCase()}</GlyphText></h2>
    {children}
  </section>
}

export function SelectionLabel({ selected, children }: { selected: boolean; children: string }) {
  const label = children.toUpperCase()
  return (
    <GlyphText emphasis={selected ? 'peak' : 'normal'}>
      {selected ? '[ ' + label + ' ]' : '  ' + label + '  '}
    </GlyphText>
  )
}

export function MenuRow({ label, number, selected, enabled, focus, run }: {
  label: string; number?: string; selected: boolean; enabled?: boolean; focus: () => void; run: () => void
}) {
  return <ServiceKey aria-label={label} aria-pressed={enabled} data-current={selected}
    onPointerMove={event => event.currentTarget.focus({ preventScroll: true })} onFocus={focus}
    onClick={() => { focus(); run() }}>
    <SelectionLabel selected={selected}>{number ? number + ' ' + label : label}</SelectionLabel>
    {enabled !== undefined && <GlyphText emphasis={enabled ? 'peak' : 'normal'}>{enabled ? 'ON' : 'OFF'}</GlyphText>}
  </ServiceKey>
}
