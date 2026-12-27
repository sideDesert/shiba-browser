import stations from './catalog.json' with { type: 'json' }
import book from './scripts.json' with { type: 'json' }
import studio from './studio.json' with { type: 'json' }

const desks = ['pacific', 'continental', 'desert', 'velvet', 'groove'] as const
const mainland = [0, 1, 3, 4]
const desert = [2]
export const networks = book.regions
export function carriers(region: number) {
  if (!Number.isInteger(region) || !networks[region]) throw new RangeError('Unknown network')
  return region === 4 ? desert : mainland
}
const mod = (n: number, size: number) => ((n % size) + size) % size
export function daypart(ms: number) {
  const hour = new Date(ms).getUTCHours()
  return hour < 5 || hour >= 23 ? 3 : hour < 12 ? 0 : hour < 19 ? 1 : 2
}
const adMs = 15000
const hosts = desks.map(id => studio.hosts[book.stations[id].host as keyof typeof studio.hosts])
const cycles = stations.map(({ songs }, station) =>
  songs.reduce((sum, song) => sum + song.durationMs + adMs, hosts[station].durationMs),
)
const sponsors = networks.map((_, region) =>
  carriers(region).flatMap(i =>
    book.stations[desks[i]].regions[region === 4 ? 0 : region].flatMap(({ product }) => {
      const spot = studio.ads[product as keyof typeof studio.ads]
      return spot ? [{ ...spot, artist: product, durationMs: adMs }] : []
    }),
  ),
)

export function stationAt(station: number, utcMs: number, region = station === 2 ? 4 : 0) {
  if (!Number.isSafeInteger(utcMs) || !carriers(region).includes(station)) {
    throw new RangeError('Expected an available station and UTC milliseconds')
  }
  const duration = cycles[station]
  const cycle = Math.floor(utcMs / duration)
  let offset = mod(utcMs, duration)
  for (const [index, song] of stations[station].songs.entries()) {
    if (offset < song.durationMs) return { station, index, song, timestamp: offset / 1000 }
    offset -= song.durationMs
    if (index === 0) {
      const host = hosts[station]
      if (offset < host.durationMs) return { station, index, voice: desks[station], song: host, timestamp: offset / 1000 }
      offset -= host.durationMs
    }
    if (offset < adMs) {
      const pool = sponsors[region]
      const shift = daypart(cycle * duration) * 5 + cycle * 3 + station * 7
      const spot = pool[mod(index * 7 + shift, pool.length)]
      return { station, index, voice: desks[station], song: spot, timestamp: offset / 1000 }
    }
    offset -= adMs
  }
  throw new RangeError('Empty station schedule')
}
