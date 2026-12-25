import { useId, type ReactNode } from 'react'
import { QRCodeSVG } from 'qrcode.react'

const sizes = { thumbnail: 88, compact: 92, preview: 140, regular: 144 }

export function InviteQR({ url, title, size = 'regular', children }: {
  url: string; title: string; size?: keyof typeof sizes; children: ReactNode
}) {
  const grain = useId()
  return <figure data-size={sizes[size]} className="grid justify-items-center gap-2">
    <div className="relative isolate overflow-hidden rounded-md border border-(--rim) bg-(--invite-qr-default-background)
      [box-shadow:inset_0_1px_var(--hardware-reflection),0_2px_0_var(--hardware-steel-face),0_4px_6px_var(--lounge-shadow)]
      bg-linear-to-br from-(--hardware-reflection) to-transparent">
      <svg aria-hidden="true" className="absolute inset-0 -z-10 size-full opacity-10">
        <filter id={grain}><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="3" /></filter>
        <rect width="100%" height="100%" filter={`url(#${grain})`} />
      </svg>
      <QRCodeSVG value={url} size={sizes[size]} marginSize={4} aria-label={title}
        fgColor="var(--invite-qr-default-foreground)" bgColor="transparent" />
    </div>
    <figcaption className="text-xs text-(--muted)">{children}</figcaption>
  </figure>
}
