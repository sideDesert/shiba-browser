import stations from './catalog.json' with { type: 'json' }

const cycles = stations.map(({ songs }) => songs.reduce((sum, song) => sum + song.durationMs, 0))

export function stationAt(station: number, utcMs: number) {
  if (!Number.isSafeInteger(utcMs) || !Number.isInteger(station) || !stations[station]) {
    throw new RangeError('Expected a station index and UTC milliseconds')
  }
  const cycle = cycles[station]
  let offset = ((utcMs % cycle) + cycle) % cycle
  const songs = stations[station].songs
  for (const [index, song] of songs.entries()) {
    if (offset < song.durationMs) return { station, index, song, timestamp: offset / 1000 }
    offset -= song.durationMs
  }
  throw new RangeError('Empty station schedule')
}
