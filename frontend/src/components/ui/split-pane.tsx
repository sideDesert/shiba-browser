import type { ComponentProps, ReactNode } from 'react'
import { Resizable, ResizableHandle, ResizablePanel } from '@ui-sdk/react/resizable'
import './split-pane.css'

type PanelSize = ComponentProps<typeof ResizablePanel>['minSize']

type SplitPaneProps = Omit<ComponentProps<typeof Resizable>, 'children'> & {
  children: ReactNode
  primaryClassName: string
  primaryMinSize?: PanelSize
  dividerLabel: string
  secondary: ReactNode
  secondaryId: string
  secondaryClassName: string
  secondarySize: { initial: PanelSize; min: PanelSize; max: PanelSize }
  onDividerKeyDown?: ComponentProps<typeof ResizableHandle>['onKeyDown']
}

export function SplitPane({
  children, primaryClassName, primaryMinSize, secondary, secondaryId, secondaryClassName, secondarySize,
  onDividerKeyDown, dividerLabel, ...layout
}: SplitPaneProps) {
  return <Resizable {...layout}>
    <ResizablePanel className={primaryClassName} minSize={primaryMinSize}>{children}</ResizablePanel>
    {secondary && <>
      <ResizableHandle className="shiba-splitter" aria-label={dividerLabel} onKeyDown={onDividerKeyDown}><span /></ResizableHandle>
      <ResizablePanel id={secondaryId} className={secondaryClassName} defaultSize={secondarySize.initial}
        minSize={secondarySize.min} maxSize={secondarySize.max} collapsible>{secondary}</ResizablePanel>
    </>}
  </Resizable>
}

export { createResizableController } from '@ui-sdk/react/resizable'
