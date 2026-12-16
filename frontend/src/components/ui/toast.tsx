import { CheckReadIcon, CloseIcon, InfoCircleIcon, UserPlusIcon } from '@solar-icons/react/linear'
import { Toast, ToastAction, ToastClose, ToastDescription, ToastRegion, ToastTitle } from '@ui-sdk/react/toast'
import { Button } from './button'
import './toast.css'

export { toast } from '@ui-sdk/react/toast'

export function AppToasts() {
  return <ToastRegion aria-label="Notifications" side="bottom" align="end" className="shiba-toast-region">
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
