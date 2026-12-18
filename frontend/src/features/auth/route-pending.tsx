import { BrandMark } from '../../components/ui/brand-mark'
import { Feedback } from '../../components/ui/feedback'

export function RoutePending({ label }: { label: string }) {
  return <div className="grid min-h-dvh place-items-center p-4 [background:var(--canvas)_var(--desktop-art)_center_/_cover_no-repeat]">
    <div className="flex items-center gap-3 rounded-lg border border-(--rim) bg-(--workbench) p-5 text-sm text-(--text)">
      <BrandMark size="loading" /><Feedback>{label}</Feedback>
    </div>
  </div>
}
