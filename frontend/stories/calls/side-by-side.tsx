import type { ReactNode } from 'react'

export function SideBySide({ stage, children }: { stage: ReactNode; children: ReactNode }) {
  return <div className="grid h-full grid-cols-[minmax(0,1fr)_min(23cqw,33cqh)] gap-(--space-8)">
    {stage}
    <ul className="flex flex-col gap-(--space-8) overflow-auto justify-center-safe">{children}</ul>
  </div>
}
