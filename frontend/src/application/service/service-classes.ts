export const svRoom = 'sv-room service-console fixed inset-0 overflow-clip bg-(--dark) grid'

export const rig = 'rig w-full min-h-full relative isolate overflow-hidden bg-(--well) text-(--shell) uppercase select-none rig-compact:text-[length:min(2.48cqw,1.85cqh)]'

export const metalFrame = `
  metal
  before:top-[0.6cqw] before:left-[0.55cqw]
  after:top-[0.6cqw] after:right-[0.55cqw]
`

export const metal = `${metalFrame} [background:var(--face)] [box-shadow:var(--depth)] rounded-[1cqw]`

export const tubeFrame = 'metal tube-frame grid [@container(aspect-ratio_>_3/2)]:[&[data-finish]_.tube-content]:max-w-[var(--tube-width,148cqh)] handheld:pointer-coarse:[--tube-width:none]'

export const tubeCenter = 'tube-center grid grid-cols-[56%_44%] items-center min-h-0 rig-wide:grid-cols-[58%_42%]'

export const tubeMenu = 'tube-menu grid grid-cols-1 text-left gap-(--space-em-45) text-[length:var(--type-scale-108)] rig-compact:text-[length:var(--type-scale-112)] rig-compact:gap-(--space-em-75)'

export const settingsList = 'settings-list grid auto-rows-[5.25cqw] max-h-[21cqw] overflow-y-auto [scrollbar-width:none] ms-[-3cqw] ps-[calc(3cqw_-_8_*_var(--pitch))] grid-cols-1'

export const settingsStudy = 'settings-study [&_.tube-content]:text-[length:2.15cqw]'

export const pictureActions = 'picture-actions flex justify-between [border-top:.23cqw_dotted] pt-[2cqw] [--pitch:.29cqw]'

export const crystalFrame = 'absolute w-[min(100%,calc(33cqh_*_160/218))] aspect-160/218 top-1/2 [transform:translateY(-50%)] rig-compact:w-[min(100%,calc(17cqh_*_160/218))]'

export const resonator = 'resonator [inset:26%_1.25%_41%_86.25%] grid place-items-center pointer-events-none rig-compact:[inset:59%_2%_24%_81.5%]'

export const accountRow = 'account-row grid grid-cols-1 gap-[1cqw] [--pitch:.26cqw] [&>.glyph-text:first-child]:opacity-80'

export const accountActions = 'account-actions flex gap-[2cqw]'
