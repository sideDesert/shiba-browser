import type { ComponentProps } from 'react'
import { ClapperboardIcon } from '@solar-icons/react/linear'
import { Button } from '../../components/ui/button'

type ScreeningButtonProps = Pick<ComponentProps<typeof Button>, 'onClick' | 'variant' | 'size'> & {
  live?: boolean
  canStart?: boolean
}

export function ScreeningButton({ live, canStart = true, ...button }: ScreeningButtonProps) {
  if (live === undefined || (!live && !canStart)) return null
  return <Button {...button}><ClapperboardIcon size={15} aria-hidden="true" /><span className="screening-label">{live ? 'Join screening' : 'Start screening'}</span></Button>
}
