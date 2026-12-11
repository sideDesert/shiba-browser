import type { ReactNode } from 'react'
import { Feedback } from './feedback'
import './skeleton.css'

export function Skeleton({ label, children, className = '', artClassName = '' }: {
  label: string; children: ReactNode; className?: string; artClassName?: string
}) {
  return <div className={className}>
    <Feedback className="sr-only">{label}</Feedback>
    <div aria-hidden="true" className={'shiba-skeleton-art ' + artClassName}>{children}</div>
  </div>
}

export function SkeletonBlock({ className = '' }: { className?: string }) {
  return <span className={'shiba-skeleton-block ' + className} />
}
