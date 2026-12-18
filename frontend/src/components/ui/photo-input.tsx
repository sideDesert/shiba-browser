import { Label } from './field'
import { Input } from './input'
import type { ReactNode, Ref } from 'react'
import { pictureError, pictureTypes } from '../../shared/picture'
import './photo-input.css'

export function PhotoInput({ size, label, children, className = '', ref, disabled, overlay, onFileChange, onInvalidFile }: {
  size?: 'compact' | 'tile'
  label: string
  children?: ReactNode
  className?: string
  ref?: Ref<HTMLInputElement>
  disabled?: boolean
  overlay?: boolean
  onFileChange: (file: File | undefined) => void
  onInvalidFile: (message: string) => void
}) {
  return <Label data-size={size} className={'grid min-w-0 gap-1 ' + (overlay ? 'shiba-photo-overlay ' : '') + className}>
    {children}
    <span>{label}</span>
    <Input ref={ref} kind="file" embedded={overlay} accept={pictureTypes.join(',')} disabled={disabled} onChange={event => {
      const input = event.currentTarget
      const file = input.files && input.files[0] || undefined
      const error = file && pictureError(file)
      if (error) {
        input.value = ''
        onInvalidFile(error)
      } else {
        onFileChange(file)
      }
    }} />
  </Label>
}
