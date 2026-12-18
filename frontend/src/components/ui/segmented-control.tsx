import type { ComponentProps } from 'react'
import { SegmentedControl as Root, SegmentedControlItem } from '@ui-sdk/react/segmented-control'
import './segmented-control.css'

type SegmentedControlProps = ComponentProps<typeof Root> & { variant?: 'regular' | 'compact' | 'preview' | 'filters' }

export function SegmentedControl({ className, variant = 'regular', ...props }: SegmentedControlProps) {
  return <Root {...props} data-variant={variant} className={className ? 'shiba-segments ' + className : 'shiba-segments'} />
}

export { SegmentedControlItem }
