import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { Button } from '../../../components/ui/button'
import { Dialog, DialogClose, DialogHeading } from '../../../components/ui/dialog'
import '../group-settings.css'

type Props = {
  title: string
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: RefObject<HTMLButtonElement | null>
  onBack?: () => void
  children: ReactNode
}

export function ChatSettingsDialog({ title, open, onOpenChange, trigger, onBack, children }: Props) {
  const back = useRef<HTMLButtonElement>(null)
  const nested = Boolean(onBack)
  useEffect(() => { if (open && back.current) back.current.focus() }, [open, nested, title])
  return <Dialog open={open} onOpenChange={onOpenChange} inline closeOnOutsidePress={false}
    backdropClassName="chat-settings-overlay" className="chat-settings-panel"
    initialFocus={() => back.current} finalFocus={() => trigger.current}>
    <DialogHeading hiddenTitle title={title} />
    {onBack ? <Button ref={back} onClick={onBack}>Back to group settings</Button>
      : <DialogClose ref={back}>Back to chat</DialogClose>}
    {children}
  </Dialog>
}
