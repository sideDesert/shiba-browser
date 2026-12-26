import stations from './catalog.json' with { type: 'json' }
import book from './scripts.json' with { type: 'json' }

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
const linkMs = 12000
const linkLength = (index: number) => (index % 4 === 0 ? linkMs : 0)
const cycles = stations.map(({ songs }) =>
  songs.reduce((sum, song, index) => sum + song.durationMs + adMs + linkLength(index), 0),
)
const sponsors = networks.map((_, region) =>
  carriers(region).flatMap((i) => book.stations[desks[i]].regions[region === 4 ? 0 : region]),
)

function insert(station: number, region: number, index: number, cycle: number, slot: number, link: boolean) {
  const id = desks[station]
  const desk = book.stations[id]
  const part = daypart(slot)
  const remote = region === 4
  if (!link) {
    const pool = sponsors[region]
    const shift = daypart(cycle * cycles[station]) * 5 + cycle * 3 + station * 7
    const spot = pool[mod(index * 7 + shift, pool.length)]
    return { title: spot.ad, artist: desk.host + ' · ' + spot.product, voice: id }
  }
  const copy = desk.regions[remote ? 0 : region]
  const edition = mod(cycle, 4)
  const base = remote ? edition * 5 : 0
  const source = mod(index / 4 + cycle, 5)
  const title = [
    copy[base + part].link,
    book.publicWire[region][part],
    book.sharedEvents[region][remote ? edition : mainland.indexOf(station)],
    book.hostContinuity[id][part],
    copy[base + 4].link,
  ][source]
  return source === 1 && !remote
    ? { title, artist: 'Arthur Finch', voice: 'public' as const }
    : { title, artist: desk.host, voice: id }
}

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
    const length = linkLength(index)
    if (offset < length + adMs) {
      const link = offset < length
      const slot = utcMs - offset
      const { voice, ...text } = insert(station, region, index, cycle, slot, link)
      return {
        station,
        index,
        voice,
        timestamp: (offset - (link ? 0 : length)) / 1000,
        song: {
          ...text,
          file: 'studio/' + region + '/' + slot + '/' + (link ? 'link' : 'ad'),
          durationMs: link ? length : adMs,
        },
      }
    }
    offset -= length + adMs
  }
  throw new RangeError('Empty station schedule')
}
