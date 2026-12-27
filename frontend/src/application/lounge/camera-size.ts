export function cameraRange(width: number, height: number) {
  const portrait = width <= 600 && width <= height
  const min = portrait ? 132 : 200
  const max = Math.max(min, portrait
    ? Math.min(280, width * .94 - 74, height * .4)
    : Math.min(400, width * .42, height * .84))
  const initial = portrait ? min : Math.min(244, Math.max(min, width * .19))
  return { portrait, min, max, initial: Math.min(max, initial) }
}

export function cameraWidth(range: { min: number; max: number; initial: number }, share?: number) {
  return share === undefined ? range.initial : range.min + (range.max - range.min) * share
}

export function cameraShare({ min, max }: { min: number; max: number }, width: number) {
  return Math.min(1, Math.max(0, (width - min) / Math.max(1, max - min)))
}

export const speakerRange = { min: 20, max: 64, initial: 23 }
