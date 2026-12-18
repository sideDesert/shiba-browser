import type { ReactNode } from 'react'
import { QRCodeSVG } from 'qrcode.react'

const sizes = { thumbnail: 88, compact: 92, preview: 140, regular: 144 }

export function InviteQR({ url, title, size = 'regular', children }: {
  url: string; title: string; size?: keyof typeof sizes; children: ReactNode
}) {
  return <figure data-size={sizes[size]} className="grid justify-items-start gap-2">
    <div className="overflow-hidden rounded-md border border-(--rim)">
      <QRCodeSVG value={url} size={sizes[size]} marginSize={4} aria-label={title}
        fgColor="var(--invite-qr-default-foreground)" bgColor="var(--invite-qr-default-background)" />
    </div>
    <figcaption className="text-xs text-(--muted)">{children}</figcaption>
  </figure>
}
