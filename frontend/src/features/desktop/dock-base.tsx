import type { ReactNode } from 'react'

export function DockBase({ children }: { children?: ReactNode }) {
  return <div className="dock-base w-[min(100%,312px)] [aspect-ratio:312_/_84] select-none acrylic">{children}</div>
}
