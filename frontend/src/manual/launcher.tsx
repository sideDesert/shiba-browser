import { Label } from '../components/ui/field'
import { AppBase } from '../components/ui/app-base'

export function HandbookIcon({ open }: { open: () => void }) {
  return <Label className="absolute top-12 left-4 sm:top-8 sm:left-7 grid justify-items-center gap-1.5 cursor-pointer">
    <span className="dock-bay relative grid place-items-center drop-shadow-lg">
      <AppBase label="Handbook" pressed={false} onPressedChange={open}>
        <span className="lounge-tv absolute inset-0 rounded-[inherit] overflow-hidden" aria-hidden="true">
          <span className="absolute inset-x-0 top-[59%] h-[13%] border-y border-(--hibari-red) bg-(--hibari-red) [box-shadow:inset_0_2px_var(--hardware-ivory),inset_0_3px_var(--hibari-red)]" />
          <span className="absolute inset-y-0 left-0 w-[18%] border-r border-(--hardware-ink) bg-linear-to-r from-(--hardware-graphite-recess) via-(--hardware-graphite-edge) to-(--hardware-ink) shadow-sm" />
          <span className="absolute inset-y-0 left-[21%] w-px bg-(--hardware-ink)/20 [box-shadow:1px_0_var(--text-on-artwork)]" />
          <span className="absolute top-[14%] left-[28%] right-[9%] h-[27%] grid place-items-center rounded-xs bg-linear-to-b from-(--hardware-graphite-face) to-(--hardware-ink) [box-shadow:inset_0_1px_2px_var(--screen-bezel),0_1px_1px_var(--text-on-artwork)]">
            <svg viewBox="0 0 44 14" className="w-[90%]" fill="var(--hardware-ivory)">
              <text x="22" y="12" textAnchor="middle" fontSize="13" fontWeight="1000" fontStyle="italic" letterSpacing="-.4">SHIBA</text>
            </svg>
          </span>
          <span className="absolute top-[47%] left-[28%] w-[54%] h-[3%] bg-(--hardware-graphite-face) rounded-full" />
          <span className="absolute inset-0 rounded-[inherit] [box-shadow:inset_1px_1px_1px_var(--screen-reflection),inset_-1px_-2px_2px_var(--shadow)]" />
        </span>
      </AppBase>
    </span>
    <span className="text-sm font-semibold text-(--text-on-artwork) rounded-sm px-1.5 bg-(--hardware-ink)/50">Handbook</span>
  </Label>
}
