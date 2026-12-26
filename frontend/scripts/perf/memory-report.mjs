import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'

const fields = {
  pssBytes: 'total.pssBytes', swapPssBytes: 'total.swapPssBytes', pssWithSwapBytes: 'total.pssWithSwapBytes',
  privateBytes: 'total.privateBytes',
  gpuPrivateBytes: 'gpu.privateBytes', rendererPrivateBytes: 'renderer.privateBytes',
  jsBytes: 'js.usedBytes', nodes: 'dom.nodes', listeners: 'dom.jsEventListeners', peakRssBytes: 'peak.total.rssBytes',
}
const mapFields = fn => Object.fromEntries(Object.keys(fields).map(key => [key, fn(key)]))

function snapshot(memory) {
  return mapFields(key => {
    const value = fields[key].split('.').reduce((obj, part) => (obj ?? {})[part], memory)
    return Number.isFinite(value) ? value : null
  })
}

function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
  const n = sorted.length
  const middle = Math.floor(n / 2)
  const value = n % 2 ? sorted[middle] : n ? (sorted[middle - 1] + sorted[middle]) / 2 : null
  return { value, n }
}

function summarize(path) {
  const run = JSON.parse(readFileSync(path, 'utf8'))
  const { journey, engine, version, rows, memory } = run
  const calls = journey === 'call-memory'
  assert.ok(calls || journey === 'retention', 'Expected retention or call-memory')
  assert.ok(engine && version && memory && memory.platform && memory.intervalMs && memory.peak && memory.end, 'Missing memory metadata')
  const viewport = calls ? run.viewport : run.profile
  assert.ok(viewport && viewport.width && viewport.height, 'Missing viewport')
  const { runs, out, ...settings } = run.settings ?? {}
  const cycles = calls ? 3 : settings.cycles
  assert.ok(Number.isSafeInteger(cycles) && cycles > 0, 'Invalid cycle count')
  const stages = calls ? ['joined', 'chat', 'left'] : ['history', 'settings', 'call', 'terminal', 'closed', 'idle']
  const first = calls ? 'initial' : 'desktop'
  const expected = [first]
  if (calls) assert.equal(run.complete, true, 'Incomplete call journey')
  else {
    assert.ok(settings.memory && settings.profile && viewport.scale && !settings.film && !settings.trace && !settings.shots,
      'Expected a dedicated memory journey')
    if (settings.delay) expected.push('delay')
  }
  assert.deepEqual(run.errors ?? (calls ? [] : null), [], 'Journey errors in ' + path)
  const samples = new Map(stages.map(stage => [stage, []]))
  const rowByName = new Map(rows.map(row => [row.name, row]))
  const check = (name, opened, closed) => {
    const row = rowByName.get(name)
    assert.ok(row && row.memory && row.memory.name === name, 'Missing memory for ' + name)
    if (calls) assert.deepEqual(row.media, { opened, attached: opened, detached: closed, stopped: closed, closed },
      'Unexpected media state at ' + name)
    return snapshot(row.memory)
  }
  check(first, 0, 0)
  assert.equal(rows.length, expected.length + stages.length * (cycles + 1), 'Incomplete cycles')
  for (let i = 0; i <= cycles; i++) {
    for (const stage of stages) {
      const name = (calls ? '' : 'retention-') + stage + '-' + i
      expected.push(name)
      samples.get(stage).push(check(name, i + 1, stage === 'left' ? i + 1 : i))
    }
  }
  assert.deepEqual(rows.map(row => row.name), expected, 'Unexpected step sequence')
  assert.deepEqual(run.responses ?? (calls ? [] : null), [], 'Unexpected HTTP responses in ' + path)
  const medians = Object.fromEntries(stages.map(stage => [
    stage, mapFields(key => median(samples.get(stage).slice(1).map(row => row[key]))),
  ]))
  const endpoint = stages.at(-1)
  const warmup = samples.get(endpoint)[0]
  const final = samples.get(endpoint).at(-1)
  const change = mapFields(key => warmup[key] === null || final[key] === null ? null : final[key] - warmup[key])
  const conditions = { journey, fixture: run.fixture ?? (calls ? 'development-server' : 'production-preview'), engine, version, viewport, settings, cycles, endpoint,
    platform: memory.platform, intervalMs: memory.intervalMs }
  return { conditions, data: { peakRssBytes: snapshot(memory).peakRssBytes, warmup, final, change, medians } }
}

function print({ conditions, base, candidate }) {
  const show = (key, value) => {
    if (value === null) return '—'
    return key.endsWith('Bytes') ? (value / 1048576).toFixed(1) : String(value)
  }
  console.log(conditions.journey, conditions.platform, conditions.settings.profile ?? conditions.engine,
    conditions.cycles, 'measured cycles. MiB and counts. — means unavailable.')
  console.log('Journey sampled peak RSS, base → candidate', show('peakRssBytes', base.peakRssBytes), '→', show('peakRssBytes', candidate.peakRssBytes))
  const keys = Object.keys(fields)
  const line = (label, values) => console.log(label.padEnd(23), values.map(v => v.padStart(10)).join(' '))
  line('Stage', ['PSS', 'SwapPss', 'PSS+swap', 'private', 'GPU priv', 'rend priv', 'JS used', 'nodes', 'listeners', 'peak RSS'])
  for (const [side, data] of Object.entries({ base, candidate })) {
    for (const phase of ['warmup', 'final', 'change']) {
      line(side + ' ' + conditions.endpoint + ' ' + phase, keys.map(key => show(key, data[phase][key])))
    }
  }
  console.log('Stage medians exclude warmup. Brackets show partial observation counts.')
  for (const stage of Object.keys(base.medians)) {
    for (const [side, data] of Object.entries({ base, candidate })) {
      line(side + ' ' + stage, keys.map(key => {
        const { value, n } = data.medians[stage][key]
        return show(key, value) + (n && n < conditions.cycles ? '[' + n + ']' : '')
      }))
    }
  }
}

const { positionals, values } = parseArgs({ allowPositionals: true, options: { json: { type: 'boolean' } } })
try {
  if (positionals.length !== 2) throw Error('Usage: node scripts/perf/memory-report.mjs <base.json> <candidate.json> [--json]')
  const [base, candidate] = positionals.map(summarize)
  assert.deepEqual(base.conditions, candidate.conditions, 'Journey, browser, platform, profile or cycle settings differ')
  const report = { conditions: base.conditions, base: base.data, candidate: candidate.data }
  if (values.json) console.log(JSON.stringify(report, null, 2))
  else print(report)
} catch (error) {
  process.exitCode = 1
  if (values.json) console.log(JSON.stringify({ error: error.message }))
  else console.error(error.message)
}
