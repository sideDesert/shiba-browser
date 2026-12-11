import { Skeleton, SkeletonBlock } from './skeleton'

const widths = ['w-28', 'w-20', 'w-32', 'w-24', 'w-16']

export function PersonRowsSkeleton({ label, count = 3, compact = false, detail = false, wrap = false, className }: {
  label: string; count?: number; compact?: boolean; detail?: boolean; wrap?: boolean; className?: string
}) {
  return <Skeleton label={label} className={className} artClassName={wrap ? 'flex flex-wrap gap-x-3 gap-y-1.5' : 'grid'}>
    {widths.slice(0, count).map(width => <div key={width} className={'flex min-w-0 items-center gap-2 ' + (wrap ? '' : 'py-1.5')}>
      <SkeletonBlock className={(compact ? 'size-6' : 'size-[34px]') + ' shrink-0 rounded-full'} />
      <div className="grid min-w-0 gap-1.5">
        <SkeletonBlock className={'h-2.5 max-w-full ' + width} />
        {detail && <SkeletonBlock className="h-2 w-14 max-w-full bg-(--skeleton-subtle-background)" />}
      </div>
    </div>)}
  </Skeleton>
}
