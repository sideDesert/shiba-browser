import { mkdir, readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import sharp from 'sharp'
import { parseSource } from './syntax.mjs'

const directory = 'src/application'
const output = directory + '/wallpaper-thumbnails'
const { program } = parseSource(await readFile(directory + '/wallpapers.ts', 'utf8'))
const width = 320
const height = 200

sharp.concurrency(1)
await mkdir(output, { recursive: true })
for (const entry of program.body) {
  if (entry.type !== 'ImportDeclaration') continue
  const file = entry.source.value
  if (!file.endsWith('.webp') || file.startsWith('./wallpaper-thumbnails/')) continue

  const image = sharp(directory + '/' + file)
  const size = await image.metadata()
  const w = Math.min(size.width, Math.round(size.height * width / height))
  const h = Math.min(size.height, Math.round(size.width * height / width))
  const left = Math.floor((size.width - w) / 2)
  const top = Math.floor((size.height - h) / 2)
  const rgb = await image.extract({ left, top, width: w, height: h })
    .resize(width, height, { fastShrinkOnLoad: false }).removeAlpha().toColourspace('srgb').raw().toBuffer()
  const luminance = Buffer.alloc(width * height)
  for (let i = 0; i < luminance.length; i++) {
    const j = i * 3
    luminance[i] = Math.round(.2125 * rgb[j] + .7154 * rgb[j + 1] + .0721 * rgb[j + 2])
  }
  await sharp(luminance, { raw: { width, height, channels: 1 } })
    .webp({ quality: 92, effort: 4 }).toFile(output + '/' + basename(file))
}
