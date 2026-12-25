import type { ReactNode } from 'react'
import { Feedback } from './feedback'

const shibaSkeletonArtClasses = `shiba-skeleton-art
  [animation:shiba-skeleton-reveal_1ms_step-end_180ms_both,shiba-skeleton-pulse_1.35s_ease-in-out_181ms_3]
  motion-reduce:[animation:shiba-skeleton-reveal_1ms_step-end_180ms_both]`

export function Skeleton({ label, children, className = '', artClassName = '' }: {
  label: string; children: ReactNode; className?: string; artClassName?: string
}) {
  return <div className={className}>
    <Feedback className="sr-only">{label}</Feedback>
    <div aria-hidden="true" className={shibaSkeletonArtClasses + ' ' + artClassName}>{children}</div>
  </div>
}

export function SkeletonBlock({ className = '', round, subtle }: { className?: string; round?: boolean; subtle?: boolean }) {
  return <span className={[
    'shiba-skeleton-block block',
    round ? 'rounded-full' : 'rounded-md',
    subtle ? 'bg-(--skeleton-subtle-background)' : 'bg-(--skeleton-default-background)',
    className,
  ].join(' ')} />
}
