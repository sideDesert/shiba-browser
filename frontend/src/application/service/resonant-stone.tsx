import { metal, resonator, crystalFrame } from './service-classes'
import { CopperWinding } from './hardware'
import { CrystalCreature } from './crystal-creature'
import { memo } from 'react'

export const ResonantStone = memo(function ResonantStone({ active, powered, paused }: { active: boolean; powered: boolean; paused: boolean }) {
  return (
    <div className={resonator}>
      <CrystalCreature active={active} powered={powered} paused={paused} />
      <div className={`crystal-socket [filter:drop-shadow(0_0.36cqw_0.4cqw_var(--dark))] ${crystalFrame}`}>
        <div className="crystal-grip absolute [inset:46%_8%_28%] rounded-[0.55cqw]" />
        <div className="crystal-collar absolute [inset:57%_8%_30%] rounded-[0.34cqw]" />
        <div className={`crystal-base absolute [inset:62%_2.8%_2.5%] ${metal}`}>
          <div className="crystal-vents absolute [inset:12%_24%_67%] grid gap-(--space-4) content-center">
            {[0, 1].map(i => <i key={i} className="rounded-(--radius-sidedesert-key) h-[3px] bg-(--ink)
              [box-shadow:inset_0_1px_1px_var(--dark),0_1px_1px_var(--edge)]" />)}
          </div>
          <div className="crystal-recess absolute [inset:41%_8%_16%] bg-(--dark) rounded-[0.4cqw] overflow-hidden">
            <CopperWinding turns={34} />
          </div>
        </div>
      </div>
    </div>
  )
})
