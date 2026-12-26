import assert from 'node:assert/strict'
import { test } from 'node:test'
import { carriers, daypart, stationAt } from '../src/application/radio/schedule.ts'
import stations from '../src/application/radio/catalog.json' with { type: 'json' }
import book from '../src/application/radio/scripts.json' with { type: 'json' }

const all = Object.values(book.stations).flatMap((desk) => desk.regions.flat())
for (const key of ['ad', 'link', 'product']) {
  test('100 different ' + key + ' entries', () => {
    assert.equal(all.length, 100)
    assert.equal(new Set(all.map((item) => item[key].trim())).size, 100)
  })
}

for (const [region, name] of book.regions.entries()) {
  test(name + ' has the right carriers, sponsors and dayparts at every boundary', () => {
    const desert = region === 4
    const available = desert ? [2] : [0, 1, 3, 4]
    assert.deepEqual(carriers(region), available)
    const local = available.flatMap(
      (i) => book.stations[['pacific', 'continental', 'desert', 'velvet', 'groove'][i]].regions[desert ? 0 : region],
    )
    for (const [i, { songs }] of stations.entries()) {
      const read = (ms) => stationAt(i, ms, region)
      if (!available.includes(i)) {
        assert.throws(() => read(0), RangeError)
        continue
      }
      const desk = book.stations[['pacific', 'continental', 'desert', 'velvet', 'groove'][i]]
      const heard = new Set()
      let time = 0
      for (let cycle = 0; cycle < 120; cycle++) {
        const ads = new Set()
        for (const [index, song] of songs.entries()) {
          assert.ok(Number.isSafeInteger(song.durationMs) && song.durationMs > 0)
          assert.deepEqual(read(time), { station: i, index, song, timestamp: 0 })
          time += song.durationMs
          assert.equal(read(time - 1).timestamp, (song.durationMs - 1) / 1000)
          if (index % 4 === 0) {
            const link = read(time)
            assert.equal(link.timestamp, 0)
            assert.equal(link.song.durationMs, 12000)
            const part = daypart(time)
            const copy = desk.regions[desert ? 0 : region]
            const edition = desert ? cycle % 4 : available.indexOf(i)
            const base = desert ? edition * 5 : 0
            assert.ok(
              [
                copy[base + part].link,
                copy[base + 4].link,
                book.publicWire[region][part],
                link.voice !== 'public' && book.hostContinuity[link.voice][part],
                book.sharedEvents[region][edition],
              ].includes(link.song.title),
            )
            heard.add(link.song.title)
            time += 12000
            assert.equal(read(time - 1).timestamp, 11.999)
          }
          const ad = read(time)
          assert.equal(ad.timestamp, 0)
          assert.equal(ad.song.durationMs, 15000)
          assert.ok(ad.song.artist.startsWith(desk.host))
          ads.add(ad.song.title)
          time += 15000
          assert.equal(read(time - 1).timestamp, 14.999)
        }
        assert.deepEqual(ads, new Set(local.map((spot) => spot.ad)))
      }
      for (const entry of desk.regions[desert ? 0 : region]) assert.ok(heard.has(entry.link), entry.link)
      assert.equal(read(-1).timestamp, 14.999)
    }
  })
}
test('UTC dayparts and invalid coordinates', () => {
  for (const [hour, part] of [
    [5, 0],
    [12, 1],
    [19, 2],
    [23, 3],
  ]) {
    assert.equal(daypart(hour * 3600000), part)
    assert.equal(daypart(hour * 3600000 - 1), (part + 3) % 4)
  }
  assert.throws(() => stationAt(-1, 0), RangeError)
  assert.throws(() => stationAt(0, NaN), RangeError)
  assert.throws(() => stationAt(0, 0, 9), RangeError)
})
