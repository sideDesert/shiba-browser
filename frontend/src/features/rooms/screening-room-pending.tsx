import { MonitorIcon } from '@solar-icons/react/linear'
import { Skeleton, SkeletonBlock } from '../../components/ui/skeleton'

export function ScreeningRoomPending({ delayed = false }: { delayed?: boolean }) {
  return <Skeleton label="Opening screening…" className={'h-full bg-(--workbench) p-2 ' + (delayed ? '' : '[--skeleton-delay:0ms]')}
    artClassName="grid h-full min-h-0 grid-rows-[minmax(0,1fr)_auto] gap-2">
    <div className="grid place-content-center justify-items-center gap-2 rounded-md bg-(--screening-media-default-background) p-3 text-sm text-(--screening-media-default-text)">
      <MonitorIcon size={28} /><span>Opening screening…</span>
    </div>
    <div className="flex justify-end gap-1.5"><SkeletonBlock className="h-8 w-20" /><SkeletonBlock className="size-8" /></div>
  </Skeleton>
}
