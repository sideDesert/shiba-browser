import type { ReactNode } from 'react'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@ui-sdk/react/popover'
import { Button } from './button'
import { LabelTooltip } from './tooltip'
import './popover.css'

type InfoPopoverProps = {
  title: string
  label: string
  onArtwork?: boolean
  icon: ReactNode
  open: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode
}

export function InfoPopover({ title, label, icon, onArtwork, open, onOpenChange, children }: InfoPopoverProps) {
  return <Popover open={open} onOpenChange={onOpenChange}>
    <LabelTooltip label={label}>
      <PopoverTrigger aria-label={label} render={<Button variant={onArtwork ? 'overlay' : 'secondary'} iconOnly />}>{icon}</PopoverTrigger>
    </LabelTooltip>
    <PopoverContent className="shiba-info-popover" side="top" align="end" sideOffset={6} collisionPadding={10}>
      <header><PopoverTitle>{title}</PopoverTitle></header>
      {open && children}
    </PopoverContent>
  </Popover>
}

export { Popover, PopoverContent, PopoverTitle, PopoverTrigger }
