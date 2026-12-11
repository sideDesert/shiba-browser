import { BrandMark } from '../../../components/ui/brand-mark'
import { Clock } from '../../../components/ui/clock'

export function TaskbarTop() {
  return <header className="flex h-9 items-center justify-between px-3 text-xs text-white [text-shadow:0_1px_3px_#241827]">
    <div className="flex items-center gap-1.5 rounded-[var(--room-radius)] bg-[#302438c9] px-2 py-1">
      <BrandMark size={18} /><h1>Shiba</h1>
    </div>
    <Clock format="date" className="rounded-[var(--room-radius)] bg-[#302438c9] px-2 py-1 font-medium" />
  </header>
}
