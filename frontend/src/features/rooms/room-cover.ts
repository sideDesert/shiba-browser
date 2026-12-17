import type { Wallpaper } from '../cinema/cinema-data'

const covers: Wallpaper[] = ['harbor', 'hillside', 'rain-garden']
export const featuredRoomCover = covers[0]

export function roomCover(id: string) {
  const index = Array.from(id).reduce((total, letter) => total + letter.charCodeAt(0), 0) % covers.length
  return covers[index]
}
