import type { ComponentProps } from 'react'
import { ClapperboardIcon } from '@solar-icons/react/linear'
import { Button } from '../../components/ui/button'

type ScreeningButtonProps = Pick<ComponentProps<typeof Button>, 'onClick' | 'variant' | 'size'> & { live: boolean }

export function ScreeningButton({ live, ...button }: ScreeningButtonProps) {
  return <Button {...button}><ClapperboardIcon size={15} aria-hidden="true" />{live ? 'Join screening' : 'Start screening'}</Button>
}
