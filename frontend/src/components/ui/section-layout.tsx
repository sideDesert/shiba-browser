import type { ReactNode } from 'react'
import { Button } from './button'
import { Tabs, TabsList, TabsPanel, TabsTab } from './tabs'
import './section-layout.css'

type SectionLayoutProps<Value extends string> = {
  mobile?: boolean
  label: string
  items: ReadonlyArray<{ value: Value; icon: ReactNode; detail?: ReactNode }>
  value: NoInfer<Value>
  onSelect: (value: Value) => void
  className?: string
  headingId?: string
  children: ReactNode
}

export function SectionLayout<Value extends string>({ mobile, label, items, value, onSelect, className = '', headingId, children }: SectionLayoutProps<Value>) {
  if (mobile) return <Tabs className={'settings-app section-tabs ' + className} value={value} onValueChange={next => {
    const selected = items.find(item => item.value === next)
    if (selected) onSelect(selected.value)
  }}>
    <TabsList data-size={items.length > 2 ? 'stacked' : 'compact'} aria-label={label}>
      {items.map(item => <TabsTab key={item.value} value={item.value}>
        {item.icon}{item.value}{item.detail}
      </TabsTab>)}
    </TabsList>
    {items.map(item => <TabsPanel key={item.value} className="settings-pane" data-size="flush" value={item.value}>
      {value === item.value && children}
    </TabsPanel>)}
  </Tabs>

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
