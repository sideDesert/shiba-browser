export function CountBadge({ count, className = '' }: { count: number; className?: string }) {
  if (count <= 0) return null
  return <span className={'grid h-4 min-w-4 shrink-0 place-items-center rounded-(--radius-full) bg-(--app-icon-badge-background) px-1 text-[10px] leading-none font-semibold text-(--app-icon-badge-text) tabular-nums ' + className}>
    {count > 99 ? '99+' : count}
  </span>
}
