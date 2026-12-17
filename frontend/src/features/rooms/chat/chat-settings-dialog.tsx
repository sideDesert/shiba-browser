import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { AltArrowLeftIcon, CloseIcon } from '@solar-icons/react/linear'
import { Button } from '../../../components/ui/button'
import { Dialog, DialogClose, DialogHeading } from '../../../components/ui/dialog'
import { WindowContent, WindowTitlebar } from '../../../components/ui/window'
import '../group-settings.css'

type Props = {
  title: string
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: RefObject<HTMLButtonElement | null>
  onBack?: () => void
  compactGroup?: boolean
  children: ReactNode
}

export function ChatSettingsDialog({ title, open, onOpenChange, trigger, onBack, compactGroup, children }: Props) {
  const back = useRef<HTMLButtonElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const nested = Boolean(onBack)
  useEffect(() => {
    const target = back.current ?? close.current
    if (open && target) target.focus()
  }, [open, nested, title])
  return <Dialog open={open} onOpenChange={onOpenChange} inline closeOnOutsidePress={false}
    backdropClassName="chat-settings-overlay" className={compactGroup ? 'chat-settings-panel chat-group-settings-panel' : 'chat-settings-panel'}
    initialFocus={() => back.current ?? close.current} finalFocus={() => trigger.current}>
    <WindowTitlebar actions={
      <DialogClose ref={close} render={<Button variant="ghost" iconOnly />} aria-label="Close chat settings">
        <CloseIcon size={16} aria-hidden="true" />
      </DialogClose>
    }>
      {onBack && <Button ref={back} variant="ghost" iconOnly aria-label="Back to group settings" onClick={onBack}>
        <AltArrowLeftIcon size={16} aria-hidden="true" />
      </Button>}
      <DialogHeading title={title} />
    </WindowTitlebar>
    <WindowContent padded={!compactGroup}>{compactGroup ? children : <div className="grid gap-2">{children}</div>}</WindowContent>
  </Dialog>
}
