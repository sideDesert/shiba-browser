import { createReadStream } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import sharp from 'sharp'

const [file, step] = process.argv.slice(2)
const stepChars = 'abcdefghijklmnopqrstuvwxyz0123456789-'
if (!file || !file.endsWith('.json') || !step || !Array.from(step).every(char => stepChars.includes(char))) {
  throw Error('Usage: node scripts/perf/film.mjs <journey.json> <step>')
}
const prefix = file.slice(0, -5)
const { timeOrigin } = JSON.parse(await readFile(file, 'utf8'))
if (!Number.isFinite(timeOrigin)) throw Error('Missing timeOrigin. Record the journey with --film.')
const samples = (await readFile(file + 'l', 'utf8')).trim().split('\n').map(line => JSON.parse(line).raw)
const index = samples.findIndex(raw => raw.name === step)
const sample = samples[index]
const first = sample && sample.inputs.length ? sample.inputs[0][0] : undefined
if (!Number.isFinite(first)) throw Error('No input recorded for ' + step)

const following = samples.slice(index + 1).find(raw => raw.inputs.length)
const next = following ? following.inputs[0][0] : Infinity
const end = index === samples.length - 1 ? Infinity : Math.min(next, Math.max(sample.end, ...sample.events.map(([at, duration]) => at + duration)))
let previous
const frames = []
for await (const line of createInterface({ input: createReadStream(prefix + '.frames.jsonl') })) {
  const { timestamp, data } = JSON.parse(line)
  if (!Number.isFinite(timestamp)) continue
  const at = timestamp * 1000 - timeOrigin
  if (at >= end) break
  const frame = { ms: at - first, data }
  if (at < first) previous = frame
  else if (!frames.length || frames.at(-1).data !== data) frames.push(frame)
}
if (!frames.length) throw Error('No compositor samples during ' + step)
if (previous) frames.unshift(previous)

const selected = frames.length <= 25 ? frames : [
  ...frames.slice(0, 5),
  ...Array.from({ length: 20 }, (_, i) => frames[5 + Math.round(i * (frames.length - 6) / 19)]),
]
const decode = frame => Buffer.from(frame.data, 'base64')
const { width, height } = await sharp(decode(selected[0])).metadata()
const columns = Math.ceil(Math.sqrt(selected.length))
const layers = []
for (const [i, frame] of selected.entries()) {
  const left = (i % columns) * (width + 4)
  const top = Math.floor(i / columns) * (height + 28)
  const label = (frame.ms < 0 ? 'Before ' : '+') + Math.round(frame.ms) + ' ms'
  layers.push({ input: decode(frame), left, top: top + 28 })
  layers.push({ left, top, input: Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="28">' +
    '<text x="6" y="20" font-size="16" font-family="sans-serif" fill="white">' + label + '</text></svg>') })
}
const output = prefix + '-' + step + '-film.png'
await sharp({ create: {
  width: columns * (width + 4), height: Math.ceil(selected.length / columns) * (height + 28),
  channels: 3, background: '#171717',
} }).composite(layers).png().toFile(output)
console.log(output, selected.length + '/' + frames.length, 'frames')
