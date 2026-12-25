export function CountBadge({ count, size, className = '' }: { count: number; size?: 'large'; className?: string }) {
  if (count <= 0) return null
  return <span data-size={size} className={'shiba-count-badge grid data-[size=large]:h-5 data-[size=large]:min-w-5 data-[size=large]:text-xs h-4 min-w-4 shrink-0 place-items-center rounded-(--radius-full) bg-(--app-icon-badge-background) px-1 text-[length:var(--type-micro)] leading-none font-semibold text-(--app-icon-badge-text) tabular-nums ' + className}>
    {count > 99 ? '99+' : count}
  </span>
}
