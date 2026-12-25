export const camera = {
  cameraDock: `camera-dock pointer-events-none min-h-0 min-w-0 shrink-0 self-center [--camera-width:clamp(180px,19vw,244px)]
    w-(--camera-width) pr-[1.5vw] max-h-[min(92%,660px)] grid items-center grid-rows-1
    [@media(max-width:600px)_and_(orientation:portrait)]:w-fit [@media(max-width:600px)_and_(orientation:portrait)]:max-w-[94%]
    [@media(max-width:600px)_and_(orientation:portrait)]:p-0`,
  cameraTile: `camera-tile flex-none relative grid place-items-center aspect-[1.6] overflow-hidden
    [background:var(--lounge-video)] text-(--lounge-video-ink) rounded-(--radius-hardware-14) [@media(max-width:600px)_and_(orientation:portrait)]:w-[118px]`,
  cameraActions: "camera-actions absolute top-(--space-4) right-(--space-4) flex gap-(--space-4) pointer-coarse:[&&]:gap-6 pointer-coarse:[&&]:top-3 pointer-coarse:[&&]:right-3 z-1",
  cameraControls: "camera-controls flex flex-wrap justify-center items-center gap-(--space-6) mt-(--space-8)",
  cameraCompact: "handheld:[&&&>.dock-base]:p-(--space-6)",
  cameraGrip: "hidden any-pointer-coarse:grid shrink-0 -mt-(--space-10) h-(--space-32) touch-none place-items-center",
  cameraRoster: "flex min-h-0 min-w-0 items-stretch gap-(--space-6) [&>ul]:min-w-0 [&>ul]:flex-1",
  cameraToggle: "hidden handheld:any-pointer-coarse:flex shrink-0 self-center",
  cameraStatus: "text-(--lounge-video-ink) text-[length:var(--type-label)] text-center",
}
