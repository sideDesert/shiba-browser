import type { ReactNode } from 'react'
import { QRCodeSVG } from 'qrcode.react'

export function InviteQR({ url, title, size = 144, children }: {
  url: string; title: string; size?: number; children: ReactNode
}) {
  return <figure className="grid justify-items-start gap-2">
    <div className="overflow-hidden rounded-md border border-(--rim)">
      <QRCodeSVG value={url} size={size} marginSize={4} aria-label={title}
        fgColor="var(--invite-qr-default-foreground)" bgColor="var(--invite-qr-default-background)" />
    </div>
    <figcaption className="text-xs text-(--muted)">{children}</figcaption>
  </figure>
}
