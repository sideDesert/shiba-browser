import { Avatar as Root, AvatarFallback, AvatarImage } from '@ui-sdk/react/avatar'
import { participantInitials } from '../../shared/initials'

export function Avatar({ name, src }: { name: string; src?: string }) {
  return <Root aria-hidden="true" data-size="regular" data-variant="round" data-hue="" className="
    shiba-avatar inline-grid place-items-center flex-none size-[34px] overflow-hidden rounded-(--radius-circle)
    [background:var(--raised)] text-(--text) text-(length:--text-xs) font-medium
    [&>img]:size-full [&>img]:object-cover [&>[data-slot=avatar-fallback]]:[background:transparent]
    [&>[data-slot=avatar-fallback]]:text-inherit [&>[data-slot=avatar-fallback]]:[font:inherit]
  ">
    {src && <AvatarImage src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />}
    <AvatarFallback>{participantInitials(name)}</AvatarFallback>
  </Root>
}
