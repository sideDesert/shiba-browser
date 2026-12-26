import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { summarizeTraffic } from './traffic.mjs'

export function reportTraffic(trials) {
  const groups = new Map()
  for (const trial of trials) {
    const { engine, version, profile, journey, run, settings, traffic, errors } = trial
    if (!settings || !settings.traffic || engine !== 'chromium' || !version || !profile || !journey || !run ||
        !Array.isArray(errors) || errors.length || !traffic || !Array.isArray(traffic.waterfall) || !traffic.waterfall.length)
      throw Error('Expected completed Chromium traffic journeys without runner errors')
    const { out, runs, ...options } = settings
    const conditions = { version, profile, journey, settings: options }
    const key = JSON.stringify(conditions)
    if (!groups.has(key)) groups.set(key, { conditions, runs: new Set(), rows: [] })
    const group = groups.get(key)
    if (group.runs.has(run)) throw Error('Duplicate traffic trial')
    group.runs.add(run)
    group.rows.push(...traffic.waterfall)
  }
  if (!groups.size) throw Error('No traffic trials found')
  return [...groups.values()].map(({ conditions, runs, rows }) => ({ conditions, runs: runs.size, ...summarizeTraffic(rows) }))
}

function read(path) {
  if (statSync(path).isFile()) return [JSON.parse(readFileSync(path, 'utf8'))]
  const files = readdirSync(path).sort()
  if (files.some(name => name.endsWith('.jsonl') && !files.includes(name.slice(0, -1)))) throw Error('Incomplete traffic directory')
  return files.filter(name => name.endsWith('.json')).map(name => JSON.parse(readFileSync(join(path, name), 'utf8')))
}

function print(groups, steps) {
  const show = value => value ?? '—'
  const line = (name, stats) => {
    const bytes = key => {
      const n = stats.observations[key]
      return String(show(stats[key])) + (n && n < stats.requests ? '[' + n + ']' : '')
    }
    console.log(name, stats.requests, bytes('decodedBytes'), bytes('encodedBytes'), bytes('headersBytes'), bytes('transferBytes'),
      bytes('uploadBytes'), show(stats.ttfbMs.p95), show(stats.durationMs.p50), show(stats.durationMs.p95),
      stats.overlapping, stats.duplicates, stats.repeats, JSON.stringify(stats.statuses),
      JSON.stringify(stats.cache), JSON.stringify(stats.encodings), JSON.stringify(stats.outcomes))
  }
  for (const group of groups) {
    console.log(JSON.stringify(group.conditions), 'runs', group.runs)
    console.log('Group | requests | decoded encoded headers transfer upload (bytes) | TTFB95 total50 total95 (ms) | overlapping duplicates repeats | status cache encoding outcome')
    for (const [name, stats] of Object.entries(group.summary)) line(name, stats)
    for (const [name, stats] of Object.entries(group.endpoints).sort((a, b) => b[1].transferBytes - a[1].transferBytes)) line(name, stats)
    if (steps) for (const [name, stats] of Object.entries(group.steps)) line(name, stats)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: { json: { type: 'boolean' }, steps: { type: 'boolean' } } })
  try {
    if (positionals.length !== 1) throw Error('Usage: node scripts/perf/traffic-report.mjs <directory-or-json> [--steps] [--json]')
    const groups = reportTraffic(read(positionals[0]))
    if (values.json) console.log(JSON.stringify(groups, null, 2))
    else print(groups, values.steps)
  } catch (error) {
    process.exitCode = 1
    if (values.json) console.log(JSON.stringify({ error: error.message }))
    else console.error(error.message)
  }
}
