import type { ReactNode, Ref } from 'react'
import { pictureError, pictureTypes } from '../../shared/picture'

export function PhotoInput({ label, children, className = '', ref, disabled, onFileChange, onInvalidFile }: {
  label: string
  children?: ReactNode
  className?: string
  ref?: Ref<HTMLInputElement>
  disabled?: boolean
  onFileChange: (file: File | undefined) => void
  onInvalidFile: (message: string) => void
}) {
  return <label className={'grid min-w-0 gap-1 ' + className}>
    {children}
    <span>{label}</span>
    <input ref={ref} type="file" accept={pictureTypes.join(',')} disabled={disabled} onChange={event => {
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
  </label>
}
