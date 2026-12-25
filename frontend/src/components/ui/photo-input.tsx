import { Label } from './field'
import { fieldChromeClasses, embeddedFieldClasses, Input } from './input'
import type { ReactNode, Ref } from 'react'
import { pictureError, pictureTypes } from '../../shared/picture'

const shibaPhotoOverlayClasses = `shiba-photo-overlay relative rounded-md [&>input]:absolute [&>input]:inset-0 [&>input]:size-full
  [&>input]:opacity-0 [&>input]:cursor-pointer data-[size=compact]:text-(length:--text-xs)
  data-[size=tile]:p-(--space-8) data-[size=tile]:text-(length:--text-xs) data-[size=tile]:leading-[16px]`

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
  return <Label data-size={size} className={'grid min-w-0 gap-1 ' + (overlay ? [fieldChromeClasses, embeddedFieldClasses, shibaPhotoOverlayClasses].join(' ') + ' ' : '') + className}>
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

type HiddenPicker = { ref: Ref<HTMLInputElement> } & (
  | { label: string; notify: (error: string) => void; onFile: (image: File) => Promise<void> }
  | { label?: never; notify?: never; onFile: (image: File) => void }
)

export function PictureFile({ ref, label, notify, onFile }: HiddenPicker) {
  return <Input kind="file" embedded hidden ref={ref} aria-label={label} accept={pictureTypes.join(',')}
    onChange={({ currentTarget }) => {
      const file = currentTarget.files && currentTarget.files[0]
      if (!file) return
      currentTarget.value = ''
      if (!notify) return onFile(file)
      const error = pictureError(file)
      if (error) return notify(error)
      void onFile(file).catch(() => notify('Cannot read image'))
    }} />
}
