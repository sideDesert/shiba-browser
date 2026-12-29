export const thumbnailWidth = 48
export const panelMinimum = { width: thumbnailWidth + 64, height: 58 }
export const expandedPanel = { width: 216, height: 154 }

export function cameraRange(width: number, height: number, touch = false) {
  const portrait = width <= 600 && width <= height
  const handheld = touch && (width <= 660 || (width <= 960 && height <= 500))
  if (handheld) {
    const min = thumbnailWidth
    const max = Math.max(min, Math.min(width * .94 - 74, portrait ? height : height * 1.5))
    return { portrait, handheld, min, max, initial: Math.min(max, 148) }
  }
  const min = portrait ? thumbnailWidth : panelMinimum.width
  const max = Math.max(portrait ? 132 : 200, portrait
    ? Math.min(280, width * .94 - 74, height * .4)
    : Math.min(400, width * .42, height * .84))
  const initial = portrait ? 132 : Math.min(244, Math.max(200, width * .19))
  return { portrait, handheld, min, max, initial: Math.min(max, initial) }
}

export function cameraWidth(range: { min: number; max: number; initial: number }, share?: number) {
  return share === undefined ? range.initial : range.min + (range.max - range.min) * share
}

export function cameraShare({ min, max }: { min: number; max: number }, width: number) {
  return Math.min(1, Math.max(0, (width - min) / Math.max(1, max - min)))
}

export const speakerRange = { min: 0, max: 100, initial: 23 }
