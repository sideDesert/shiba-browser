import { settingsTarget } from './settings-target'
import type { ComponentProps } from 'react'
import { Input } from './input'

const glyphInputClasses = `glyph-input ${settingsTarget} appearance-none w-full min-w-0 border-0 rounded-none p-0 [background:transparent]
  text-(--screen-peak) caret-current uppercase focus:outline-none [font:400_calc(10_*_var(--pitch))/1.5_Shiba_Matrix,monospace]
  [text-shadow:0_0_var(--bloom)_currentColor] [&::selection]:text-(--screen-glass) [&::selection]:bg-(--screen-peak)
  focus:[background:radial-gradient(circle,var(--screen-phosphor)_46%,transparent_58%)_left_bottom/var(--pitch)_var(--pitch)_repeat-x]`

type Props = Omit<Extract<ComponentProps<typeof Input>, { kind?: 'text'; multiline?: false }>,
  'kind' | 'embedded' | 'className' | 'multiline' | 'type'>

export function GlyphInput(props: Props) {
  return <Input autoComplete="off" spellCheck={false} {...props} embedded className={glyphInputClasses} />
}
