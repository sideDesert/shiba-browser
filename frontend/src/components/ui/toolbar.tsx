import type { ComponentProps } from 'react'
import './toolbar.css'

type ToolbarProps = Omit<ComponentProps<'div'>, 'ref'> & { as?: 'div' | 'header' }

export function Toolbar({ as: Container = 'div', className = '', ...props }: ToolbarProps) {
  return <Container {...props} className={'shiba-toolbar ' + className} />
}

export function ActionGroup({ className = '', ...props }: ComponentProps<'div'>) {
  return <div {...props} className={'shiba-action-group ' + className} />
}
