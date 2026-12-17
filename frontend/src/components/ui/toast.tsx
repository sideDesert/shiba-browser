import { useSyncExternalStore } from 'react'
import { CheckReadIcon, CloseIcon, InfoCircleIcon, UserPlusIcon } from '@solar-icons/react/linear'
import { toast, Toast, ToastAction, ToastClose, ToastDescription, ToastRegion, ToastTitle } from '@ui-sdk/react/toast'
import { Button } from './button'
import './toast.css'

export { toast }

function subscribeFullscreen(notify: () => void) {
  document.addEventListener('fullscreenchange', notify)
  return () => document.removeEventListener('fullscreenchange', notify)
}

export function AppToasts({ top = false }: { top?: boolean }) {
  const fullscreen = useSyncExternalStore(subscribeFullscreen, () => document.fullscreenElement, () => null)
  const visible = useSyncExternalStore(toast.subscribe, () => toast.toasts().length > 0, () => false)
  if (!visible) return null
  return <ToastRegion container={fullscreen} aria-label="Notifications" side={top ? 'top' : 'bottom'} align={top ? 'center' : 'end'} className="shiba-toast-region">
    {item => {
      const request = item.data === 'friend-request'
      const Icon = request ? UserPlusIcon : item.type === 'success' ? CheckReadIcon : InfoCircleIcon
      return <Toast key={item.id} className="shiba-toast">
        <span className="shiba-toast-icon"><Icon size={18} aria-hidden="true" /></span>
        <div className="shiba-toast-copy">
          <ToastTitle />
          {item.description && <ToastDescription dir="auto" />}
        </div>
        {item.action && <ToastAction className="shiba-toast-action" aria-label={request ? 'View requests' : undefined} render={<Button size="compact" />} />}
        {item.dismissible !== false && <ToastClose className="shiba-toast-dismiss" aria-label="Dismiss notification" render={<Button variant="ghost" size="compact" iconOnly />}>
          <CloseIcon size={15} aria-hidden="true" />
        </ToastClose>}
      </Toast>
    }}
  </ToastRegion>
}
