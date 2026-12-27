import assert from 'node:assert/strict'
import { mkdtemp, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import sharp from 'sharp'
import { radioCrops, trimSheet } from '../scripts/radio-art.ts'

const windows = {
  editions: [[83, 104, 334, 287], [991, 104, 339, 287], [1448, 104, 331, 287]],
  groove: [[142, 102, 353, 322]],
}

for (const [name, views] of Object.entries(windows)) {
  test(name + ' delivery preserves every displayed pixel with sampling margin', async t => {
    const folder = await mkdtemp(join(tmpdir(), 'radio-art-'))
    t.after(() => rm(folder, { recursive: true, force: true }))
    const source = join('src/application/radio', name + '.png')
    const output = await trimSheet(name, source, folder)
    assert.ok((await stat(output)).size < (await stat(source)).size)
    const crop = radioCrops[name]
    for (const [x, y, width, height] of views) {
      assert.ok(x >= crop.left + 16 && y >= crop.top + 16)
      assert.ok(x + width <= crop.left + crop.width - 16 && y + height <= crop.top + crop.height - 16)
    }
    const original = await sharp(source).extract(crop).raw().toBuffer()
    const delivered = await sharp(output).raw().toBuffer()
    assert.ok(original.equals(delivered))
  })
}
