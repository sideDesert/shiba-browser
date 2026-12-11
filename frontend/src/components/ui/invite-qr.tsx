import type { ReactNode } from 'react'
import { QRCodeSVG } from 'qrcode.react'

export function InviteQR({ url, title, size = 144, children }: {
  url: string; title: string; size?: number; children: ReactNode
}) {
  return <figure className="grid justify-items-start gap-1">
    <QRCodeSVG value={url} size={size} marginSize={4} title={title} />
    <figcaption className="text-xs text-(--muted)">{children}</figcaption>
  </figure>
}
