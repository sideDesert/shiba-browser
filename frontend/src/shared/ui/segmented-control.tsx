import type { ComponentProps } from 'react'
import { SegmentedControl as Root, SegmentedControlItem } from '@ui-sdk/react/segmented-control'
import './segmented-control.css'

export function SegmentedControl({ className, ...props }: ComponentProps<typeof Root>) {
  return <Root {...props} className={className ? 'shiba-segments ' + className : 'shiba-segments'} />
}

export { SegmentedControlItem }
