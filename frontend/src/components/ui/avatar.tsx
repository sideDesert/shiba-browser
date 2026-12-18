import { Avatar as Root, AvatarFallback, AvatarImage } from '@ui-sdk/react/avatar'
import { participantInitials } from '../../shared/initials'
import './avatar.css'

type AvatarProps = {
  name: string
  src?: string
  initials?: string
  group?: boolean
  size?: 'stacked' | 'small' | 'compact' | 'regular' | 'large' | 'profile' | 'preview' | 'initials'
  variant?: 'round' | 'message'
  colorKey?: string
  className?: string
}

export function Avatar({ name, src, initials, group, size = 'regular', variant = 'round', colorKey, className }: AvatarProps) {
  const key = colorKey ?? (group ? name : '')
  const hue = key && Array.from(key).reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % 4
  return <Root aria-hidden="true" className={className ? 'shiba-avatar ' + className : 'shiba-avatar'}
    data-size={size} data-variant={variant} data-hue={hue} data-group={group || undefined}>
    {src && <AvatarImage src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />}
    <AvatarFallback>{initials ?? participantInitials(name)}</AvatarFallback>
  </Root>
}
