import type { ComponentProps } from 'react'
import './toolbar.css'

type ToolbarProps = Omit<ComponentProps<'div'>, 'ref'> & { as?: 'div' | 'header'; size?: 'filters' | 'actions' }

export function Toolbar({ as: Container = 'div', size, className = '', ...props }: ToolbarProps) {
  return <Container {...props} data-size={size} className={'shiba-toolbar ' + className} />
}

export function ActionGroup({ className = '', ...props }: ComponentProps<'div'>) {
  return <div {...props} className={'shiba-action-group ' + className} />
}
