import type { ComponentProps, ReactNode } from 'react'
import {
  Dialog as SDKDialog, DialogBackdrop, DialogClose as SDKDialogClose, DialogContent,
  DialogDescription, DialogTitle,
} from '@ui-sdk/react/dialog'
import { Button } from './button'
import './dialog.css'

type DialogProps = Pick<ComponentProps<typeof SDKDialog>, 'open' | 'onOpenChange' | 'dismissible' | 'closeOnOutsidePress'>
  & Pick<ComponentProps<typeof DialogContent>, 'initialFocus' | 'finalFocus' | 'inline' | 'onKeyDownCapture'>
  & { trigger?: ReactNode; backdropClassName?: string; className?: string; children: ReactNode }

export function Dialog({ open, onOpenChange, dismissible, closeOnOutsidePress, inline, trigger, backdropClassName,
  className = 'shiba-dialog', children, ...content }: DialogProps) {
  return <SDKDialog open={open} onOpenChange={onOpenChange} dismissible={dismissible}
    modal={inline ? 'trap-focus' : true} closeOnOutsidePress={closeOnOutsidePress}>
    {trigger}
    {backdropClassName && <DialogBackdrop className={backdropClassName} />}
    <DialogContent inline={inline} className={className} {...content}>{children}</DialogContent>
  </SDKDialog>
}

export function DialogHeading({ title, description, hiddenTitle }: { title: ReactNode; description?: ReactNode; hiddenTitle?: boolean }) {
  return <>
    <DialogTitle className={hiddenTitle ? 'sr-only' : undefined}>{title}</DialogTitle>
    {description && <DialogDescription>{description}</DialogDescription>}
  </>
}

export function DialogActions({ children }: { children: ReactNode }) {
  return <div className="shiba-dialog-actions">{children}</div>
}

export function DialogClose({ children, ...props }: ComponentProps<typeof SDKDialogClose>) {
  return <SDKDialogClose render={<Button />} {...props}>{children}</SDKDialogClose>
}

export { DialogShortcut, DialogTrigger } from '@ui-sdk/react/dialog'
export {
  AlertDialog, AlertDialogBackdrop, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogTitle,
} from '@ui-sdk/react/alert-dialog'
