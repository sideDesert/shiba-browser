import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual, parseArgs } from 'node:util'

const common = ['duration', 'firstFeedbackEstimate', 'lastKeyFeedbackEstimate', 'inputToLastPresentation', 'inputBlocking',
  'inputToResult', 'lastKeyToResult', 'inputToHandler', 'firstFrameCallback', 'gapP95', 'worstGap', 'worstInteraction',
  'interactionP95', 'longestInputDelay', 'longestProcessing', 'longestPresentation', 'TaskDuration', 'worstTask', 'blocking', 'encodedBytes', 'transferBytes']
const shutter = ['inputToRequest', 'inputToAnimationReady', 'requestToSlide', 'inputToSlide',
  'clickToMount', 'clickToMotion', 'clickToSlide', 'clickToReady', 'inputToReady', 'motion.worstGap', 'travel.worstGap']

function distribution(samples) {
  const values = samples.filter(Number.isFinite).sort((a, b) => a - b)
  const n = values.length
  const middle = Math.floor(n / 2)
  const median = !n ? null : n % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2
  return { median, n }
}

const difference = (a, b) => Number((b - a).toFixed(3))

function step(name, before, after, paired) {
  const keys = [...common]
  if (name === 'desktop') keys.push('dock', 'fcp', 'ttfb')
  const transitions = ['settings-open', 'settings-reopen', 'settings-close']
  if (name === 'busy-reopen-and-dial' || transitions.some(key => name === key || name.startsWith(key + '-'))) keys.push(...shutter)
  const metrics = {}
  for (const key of keys) {
    const parts = key.split('.')
    const value = row => parts.reduce((obj, field) => (obj ?? {})[field], row)
    const base = distribution(before.map(value))
    const candidate = distribution(after.map(value))
    const delta = base.n && candidate.n ? difference(base.median, candidate.median) : null
    metrics[key] = { base, candidate, delta }
    if (paired) {
      const changes = before.flatMap((row, index) => {
        const a = value(row)
        const b = value(after[index])
        return Number.isFinite(a) && Number.isFinite(b) ? [difference(a, b)] : []
      })
      metrics[key].paired = { ...distribution(changes), lower: changes.filter(n => n < 0).length }
    }
  }
  return { name, metrics }
}

function conditions({ engine, version, profile, settings }) {
  const { runs, out, ...options } = settings
  return { engine, version, viewport: profile, settings: options }
}

function expectedResponses({ journey, responses, rows, errors }) {
  const busy = journey === 'calls' ? 'calls-screening-busy' : journey === 'responsiveness' ? 'busy-send-failure' : null
  if (!busy) return responses.length === 0
  const pending = ['calls-accept-guest', 'calls-pending-guest', 'calls-leave-pending']
  let phase = -1
  let polls = 0
  if (journey === 'calls') {
    for (const response of responses) {
      if (!Array.isArray(response)) return false
      const next = pending.indexOf(response[0])
      if (next < 0) break
      if (next < phase || !isDeepStrictEqual(response, [pending[next], 404, '/api/rooms'])) return false
      if (response[0] === 'calls-leave-pending' && next !== phase) {
        const start = rows.findIndex(row => row.name === pending[0])
        const sequence = rows.slice(start, start + pending.length + 1).map(row => row.name)
        if (phase < 0 || !isDeepStrictEqual(sequence, [...pending, 'calls-screening-options'])) return false
      }
      phase = next
      polls++
    }
  }
  if (errors.length && polls === responses.length && !rows.some(row => row.name === busy)) return true
  return isDeepStrictEqual(responses.slice(polls), [[busy, 409, '/api/rooms']])
}

const pairId = trial => (trial.batch ?? 1) + '/' + trial.run

export function compare(base, candidate, { paired = false, partial = false } = {}) {
  const issues = []
  const groups = new Map()
  const errors = []
  for (const [side, trials] of Object.entries({ base, candidate })) {
    if (!trials.length) errors.push(side + ' has no runs')
    for (const trial of trials) {
      const { journey, settings, profile, engine, version, rows, responses, run } = trial
      const label = side + (trial.batch ? ' pair ' + trial.batch : '') + ' ' + trial.prefix
      if (!settings || !settings.profile || !journey || !engine || !version || !profile || !profile.width ||
          !profile.height || !profile.scale || !Number.isInteger(run) || run < 1 ||
          !['cpu', 'latency', 'bandwidth', 'delay', 'cycles'].every(key => Number.isFinite(settings[key]))) {
        errors.push(label + ' incomplete run metadata')
        continue
      }
      const key = settings.profile + '/' + journey
      if (!groups.has(key)) groups.set(key, { journey, conditions: conditions(trial), base: [], candidate: [], errors: [] })
      const group = groups.get(key)
      const reject = reason => group.errors.push(label + ' ' + reason)
      if (settings.trace || settings.shots || settings.film || settings.memory || settings.traffic || settings.gzip) reject('diagnostic runs cannot be scored')
      if (!isDeepStrictEqual(group.conditions, conditions(trial))) reject('browser, viewport or settings mismatch')
      if (!Array.isArray(rows) || rows.length < 2 || rows.some(row => !row || !row.name || !Number.isFinite(row.duration)) ||
          rows[0].name !== 'desktop') reject('incomplete rows')
      else if (new Set(rows.map(row => row.name)).size !== rows.length) reject('duplicate steps')
      else if (!Array.isArray(trial.errors) || !Array.isArray(responses)) reject('missing error log')
      else if (!expectedResponses(trial)) reject('unexpected or missing responses ' + JSON.stringify([...responses, ...trial.errors]))
      if (group[side].some(item => pairId(item) === pairId(trial))) reject('duplicate trial')
      group[side].push(trial)
    }
  }
  const comparisons = []
  for (const [key, group] of groups) {
    const { journey, conditions, base } = group
    let { candidate } = group
    if (!base.length || !candidate.length) errors.push(key + ' missing ' + (base.length ? 'candidate' : 'base'))
    errors.push(...group.errors)
    if (!base.length || !candidate.length || group.errors.length) continue
    if (paired) {
      const byId = new Map(candidate.map(t => [pairId(t), t]))
      if (base.length !== byId.size || base.some(t => !byId.has(pairId(t)))) {
        errors.push(key + ' mismatched pair IDs')
        continue
      }
      candidate = base.map(t => byId.get(pairId(t)))
    }
    const all = [...base, ...candidate]
    const longest = all.reduce((a, b) => a.rows.length >= b.rows.length ? a : b)
    const names = longest.rows.map(row => row.name)
    const count = Math.min(...all.map(t => t.rows.length))
    for (const trial of all) {
      const n = trial.rows.length
      const side = base.includes(trial) ? 'base' : 'candidate'
      const label = key + ' ' + side + ' ' + pairId(trial)
      if (!trial.rows.every((row, i) => row.name === names[i])) group.errors.push(label + ' different step sequence')
      if (trial.errors.length) {
        const message = String(trial.errors[0])
        const failed = message.slice(0, Math.max(0, message.indexOf(' ')))
        const identified = trial.errors.length === 1 && failed && Array.from(failed).every(char => 'abcdefghijklmnopqrstuvwxyz0123456789-'.includes(char))
        if (!partial || !identified || names[n] !== failed) group.errors.push(label + ' ' + JSON.stringify(trial.errors))
        else issues.push({ journey, profile: conditions.settings.profile, side, pair: pairId(trial),
          error: trial.errors[0], unscored: names.slice(n) })
      } else if (n !== names.length) group.errors.push(label + ' incomplete step sequence')
    }
    if (group.errors.length) {
      errors.push(...group.errors)
      continue
    }
    const trials = { base: base.length, candidate: candidate.length }
    const steps = names.slice(0, count).map((name, i) => step(name, base.map(t => t.rows[i]), candidate.map(t => t.rows[i]), paired))
    comparisons.push({ journey, conditions, trials, steps })
  }
  return { errors, issues, comparisons }
}

function read(dir, errors) {
  const files = readdirSync(dir).sort()
  for (const name of files) {
    if (name.endsWith('.jsonl') && !name.endsWith('.frames.jsonl') && !files.includes(name.slice(0, -1))) errors.push('Incomplete run ' + join(dir, name))
  }
  return files.filter(name => name.endsWith('.json')).map(name => {
    const path = join(dir, name)
    try {
      return JSON.parse(readFileSync(path, 'utf8'))
    } catch (error) {
      throw Error(path + ' ' + error.message)
    }
  })
}

function print({ errors, issues, comparisons }) {
  for (const issue of issues) console.error('Partial journey', JSON.stringify(issue))
  for (const error of errors) console.error(error)
  console.log('Medians base → candidate (change), ms or bytes. Brackets show observed trials. — means unavailable.')
  const show = ({ median, n }, total) => n === 0 ? '—' : median + (n === total ? '' : '[' + n + '/' + total + ']')
  for (const { journey, conditions, trials, steps } of comparisons) {
    console.log(journey, JSON.stringify(conditions), 'trials', trials.base, '→', trials.candidate)
    for (const { name, metrics } of steps) {
      const values = Object.entries(metrics).map(([key, { base, candidate, delta, paired }]) => {
        if (!base.n && !candidate.n) return key + '=—'
        const change = delta === null ? '' : '(' + (delta > 0 ? '+' : '') + delta + ')'
        const pairs = paired && paired.n ? ' paired=' + paired.median + ' lower=' + paired.lower + '/' + paired.n : ''
        return key + '=' + show(base, trials.base) + '→' + show(candidate, trials.candidate) + change + pairs
      })
      console.log(name, values.join(' '))
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: {
    json: { type: 'boolean' }, paired: { type: 'boolean' }, partial: { type: 'boolean' },
  } })
  let report
  try {
    if (positionals.length < 2 || positionals.length % 2 || !values.paired && positionals.length !== 2) {
      throw Error('Usage: node scripts/perf/compare.mjs <base-dir> <candidate-dir> [--paired [<base-dir> <candidate-dir> ...]] [--partial] [--json]')
    }
    const errors = []
    const sides = [[], []]
    positionals.forEach((dir, index) => {
      for (const trial of read(dir, errors)) sides[index % 2].push({ ...trial, batch: Math.floor(index / 2) + 1 })
    })
    report = compare(...sides, values)
    report.errors.push(...errors)
  } catch (error) {
    report = { errors: [error.message], issues: [], comparisons: [] }
  }
  if (report.errors.length || report.issues.length) process.exitCode = 1
  if (values.json) console.log(JSON.stringify(report, null, 2))
  else print(report)
}
