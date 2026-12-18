import { BrandMark } from '../../../components/ui/brand-mark'
import { Clock } from '../../../components/ui/clock'

export function TaskbarTop() {
  return <header className="flex h-9 items-center justify-between px-3 text-xs text-(--taskbar-concept-default-text) [text-shadow:0_1px_3px_var(--taskbar-concept-default-text-shadow)]">
    <div className="flex items-center gap-1.5 rounded-md bg-(--taskbar-concept-label-background) px-2 py-1">
      <BrandMark size="taskbar" /><h1>Shiba</h1>
    </div>
    <div className="rounded-md bg-(--taskbar-concept-label-background) px-2 py-1 font-medium"><Clock format="date" /></div>
  </header>
}
