import type { ReactNode } from 'react'
import { aqua } from '../../src/application/lounge/aqua/styles'

export function Filmstrip({ children }: { children: ReactNode }) {
  return <div className={aqua.floatArea + ' flex items-end justify-center'}>
    <ul className="pointer-events-auto flex gap-(--space-8) max-w-full overflow-auto [&>li]:w-[min(21cqw,31cqh)]">{children}</ul>
  </div>
}
