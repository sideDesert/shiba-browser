import { BellIcon } from '@solar-icons/react/linear'
import { AnalogButton, type AnalogButtonState } from '../../components/ui/analog-button'

export function NotificationButton(props: AnalogButtonState) {
  return <AnalogButton {...props} label="Notifications" light="amber"><BellIcon size={21} /></AnalogButton>
}

export function WifiButton(props: AnalogButtonState) {
  return <AnalogButton {...props} label="Wi-Fi" light="blue">
    <svg width="23" height="23" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M2.5 9Q12 .5 21.5 9M6 13Q12 7.5 18 13" fill="none" stroke="currentColor" strokeWidth="2.6" />
      <circle cx="12" cy="17.5" r="2.1" />
    </svg>
  </AnalogButton>
}
