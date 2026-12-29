export const camera = {
  cameraDock: `camera-dock [&>.dock-base]:relative pointer-events-none min-h-0 min-w-0 shrink-0 self-center [--camera-width:clamp(200px,19vw,244px)] [--camera-tile-width:132px]
    w-(--camera-width) pr-[1.5vw] max-h-[min(92%,660px)] grid items-center grid-rows-1
    [@media(max-width:600px)_and_(orientation:portrait)]:w-fit [@media(max-width:600px)_and_(orientation:portrait)]:max-w-[94%]
    [@media(max-width:600px)_and_(orientation:portrait)]:p-0`,
  cameraTile: `camera-tile flex-none relative grid place-items-center aspect-[1.6] overflow-hidden
    [background:var(--lounge-video)] text-(--lounge-video-ink) rounded-(--radius-hardware-14) [@media(max-width:600px)_and_(orientation:portrait)]:w-(--camera-tile-width) pointer-coarse:[&_video]:pointer-events-none`,
  cameraActions: "camera-actions absolute top-(--space-4) right-(--space-4) flex gap-(--space-4) pointer-coarse:[&&]:gap-6 pointer-coarse:[&&]:top-4 pointer-coarse:[&&]:right-4 z-1",
  cameraControls: "camera-controls flex flex-wrap justify-center items-center gap-(--space-6) mt-(--space-8)",
  cameraCompact: "handheld:[&&&>.dock-base]:p-(--space-6)",
  cameraRoster: "camera-roster flex min-h-0 min-w-0 items-stretch gap-(--space-6) [&>ul]:min-w-0 [&>ul]:flex-1",
  cameraToggle: "camera-toggle hidden handheld:any-pointer-coarse:flex shrink-0 self-center",
}

export const cameraEdges = {
  n: 'inset-x-(--space-18) top-0 h-(--space-6) cursor-ns-resize',
  s: 'inset-x-(--space-18) bottom-0 h-(--space-6) cursor-ns-resize',
  w: 'inset-y-(--space-18) left-0 w-(--space-6) cursor-ew-resize',
  e: 'inset-y-(--space-18) right-0 w-(--space-6) cursor-ew-resize',
  nw: 'top-0 left-0 size-(--space-18) cursor-nwse-resize',
  ne: 'top-0 right-0 size-(--space-18) cursor-nesw-resize',
  sw: 'bottom-0 left-0 size-(--space-18) cursor-nesw-resize',
  se: 'bottom-0 right-0 size-(--space-18) cursor-nwse-resize',
}
