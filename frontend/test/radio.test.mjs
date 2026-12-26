import assert from 'node:assert/strict'
import { test } from 'node:test'
import { stationAt } from '../src/application/radio/schedule.ts'
import stations from '../src/application/radio/catalog.json' with { type: 'json' }

for (const [i, { name, songs }] of stations.entries()) {
  test(name + ' tunes to the correct millisecond across track and loop boundaries', () => {
    let start = 0
    for (const [index, song] of songs.entries()) {
      assert.ok(Number.isSafeInteger(song.durationMs) && song.durationMs > 0)
      assert.deepEqual(stationAt(i, start), { station: i, index, song, timestamp: 0 })
      start += song.durationMs
      assert.equal(stationAt(i, start - 1).timestamp, (song.durationMs - 1) / 1000)
    }
    assert.deepEqual(stationAt(i, start), stationAt(i, 0))
    assert.deepEqual(stationAt(i, -1), stationAt(i, start - 1))
    const utc = Date.parse('2026-12-26T10:35:00.123Z')
    assert.deepEqual(stationAt(i, utc), stationAt(i, utc + start))
  })
}

test('invalid station or time does not produce a playable timestamp', () => {
  assert.throws(() => stationAt(-1, 0), RangeError)
  assert.throws(() => stationAt(0, NaN), RangeError)
})
