import type { ComponentType } from 'react'
import type { StoryObj } from '@storybook/react-vite'

export type Sample = { subject: string; state: string; text?: string; count?: number }
export type Check = NonNullable<StoryObj<Sample>['play']>

export function scenarios(View: ComponentType<Sample>, check: Check, subject: string) {
  return (state: string, controls: Pick<Sample, 'text' | 'count'> = {}): StoryObj<Sample> => ({
    args: { subject, state, ...controls },
    argTypes: { subject: { table: { disable: true } }, state: { table: { disable: true } } },
    render: (args) => (
      <main className="grid min-h-dvh place-items-center bg-(--workbench) text-(--text)">
        <div
          className={
            ['Window', 'TitleBar', 'ResizeHandles', 'WindowDetails'].includes(subject)
              ? 'relative h-dvh w-full'
              : 'grid w-full max-w-sm min-w-0 gap-4 p-6'
          }
        >
          <View key={JSON.stringify(args)} {...args} />
        </div>
      </main>
    ),
    play: check,
  })
}

export function drag(target: HTMLElement, start: number, end: number) {
  const capture = target.setPointerCapture
  const release = target.releasePointerCapture
  const has = target.hasPointerCapture
  target.setPointerCapture = () => {}
  target.releasePointerCapture = () => {}
  target.hasPointerCapture = () => true
  try {
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'lostpointercapture']) {
      target.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerType: 'touch',
          pointerId: 21,
          isPrimary: true,
          buttons: type === 'pointerdown' || type === 'pointermove' ? 1 : 0,
          clientX: type === 'pointerdown' ? start : end,
          clientY: target.getBoundingClientRect().top + 2,
        })
      )
    }
  } finally {
    target.setPointerCapture = capture
    target.releasePointerCapture = release
    target.hasPointerCapture = has
  }
}
