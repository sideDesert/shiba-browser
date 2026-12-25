export const camera = {
  cameraDock: `camera-dock pointer-events-none min-h-0 min-w-0 shrink-0 self-center [--camera-width:clamp(180px,19vw,244px)]
    w-(--camera-width) pr-[1.5vw] max-h-[min(92%,660px)] grid items-center grid-rows-1
    [@media(max-width:600px)_and_(orientation:portrait)]:w-[94%] [@media(max-width:600px)_and_(orientation:portrait)]:p-0`,
  cameraTile: `camera-tile flex-none relative grid place-items-center aspect-[1.6] overflow-hidden
    [background:var(--lounge-video)] text-(--lounge-video-ink) rounded-(--radius-hardware-14) [@media(max-width:600px)_and_(orientation:portrait)]:w-[118px]`,
  cameraActions: "camera-actions absolute top-(--space-4) right-(--space-4) flex gap-(--space-4) z-1",
  cameraControls: "camera-controls flex flex-wrap justify-center items-center gap-(--space-6) mt-(--space-8)",
  cameraStatus: "text-(--lounge-video-ink) text-[length:var(--type-label)] text-center",
}
