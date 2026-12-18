import type { ComponentProps } from 'react'
import { Button } from './button'
import './image-choice.css'

type ImageChoiceProps = Pick<ComponentProps<typeof Button>, 'disabled' | 'onClick'> & {
  size?: 'compact'
  label: string
  backgroundImage: string
  selected: boolean
}

export function ImageChoice({ size, label, backgroundImage, selected, ...actions }: ImageChoiceProps) {
  return <Button variant="unstyled" className="shiba-image-choice" size={size} aria-pressed={selected} {...actions}>
    <span aria-hidden="true" style={{ backgroundImage }} />{label}
  </Button>
}
