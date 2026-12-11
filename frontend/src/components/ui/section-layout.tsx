import type { ReactNode } from 'react'
import { Button } from './button'
import './section-layout.css'

type SectionLayoutProps<Value extends string> = {
  label: string
  items: ReadonlyArray<{ value: Value; icon: ReactNode; detail?: ReactNode }>
  value: NoInfer<Value>
  onSelect: (value: Value) => void
  className?: string
  headingId?: string
  children: ReactNode
}

export function SectionLayout<Value extends string>({ label, items, value, onSelect, className = '', headingId, children }: SectionLayoutProps<Value>) {
  return <div className={'settings-app ' + className}><div className="settings-layout">
    <nav className="settings-sidebar" aria-label={label}>
      {items.map(item => <Button key={item.value} variant="unstyled" className="settings-nav"
        aria-current={item.value === value || undefined} onClick={() => onSelect(item.value)}>
        {item.icon}{item.value}{item.detail}
      </Button>)}
    </nav>
    <section key={value} className="settings-pane" aria-labelledby={headingId}>{children}</section>
  </div></div>
}
