import assert from 'node:assert/strict'
import test from 'node:test'
import { compare } from '../scripts/perf/compare.mjs'

function trial(run = 1, duration = 80) {
  return {
    prefix: 'phone-launch-' + run, run, journey: 'launch', engine: 'chromium', version: '143',
    profile: { width: 390, height: 844, scale: 2, touch: true },
    settings: { profile: 'phone', out: 'base', runs: 1, cpu: 1, latency: 0, bandwidth: 0, delay: 0, cycles: 1 },
    errors: [], responses: [],
    rows: [{ name: 'desktop', duration }, { name: 'settings-open', duration, motion: { worstGap: 20 }, worstInteraction: null }],
  }
}

test('step medians use actual observations and distinguish zero from missing', () => {
  const first = trial(1, 30)
  first.rows[1].worstInteraction = 16
  const after = trial(1, 40)
  after.settings.out = 'new'
  after.settings.runs = 3
  after.rows[1].TaskDuration = 0
  const { errors, comparisons } = compare([first, trial(2, 80)], [after, trial(2, 20), trial(3, 90)])
  assert.deepEqual(errors, [])
  assert.deepEqual(comparisons[0].trials, { base: 2, candidate: 3 })
  const { name, metrics } = comparisons[0].steps[1]
  assert.equal(name, 'settings-open')
  assert.deepEqual(metrics.duration, { base: { median: 55, n: 2 }, candidate: { median: 40, n: 3 }, delta: -15 })
  assert.equal(metrics['motion.worstGap'].base.median, 20)
  assert.deepEqual(metrics.worstInteraction, { base: { median: 16, n: 1 }, candidate: { median: null, n: 0 }, delta: null })
  assert.deepEqual(metrics.TaskDuration.candidate, { median: 0, n: 1 })
})

test('incompatible, instrumented and incomplete runs cannot contribute scores', () => {
  for (const change of [
    t => t.version = '144', t => t.engine = 'webkit', t => t.profile.scale = 3, t => t.settings.profile = 'tablet',
    t => t.settings.cpu = 4, t => t.settings.light = true, t => t.settings.shots = 'all', t => t.settings.trace = true, t => t.settings.film = true, t => t.settings.memory = true,
    t => t.rows.pop(), t => t.rows.push(t.rows[1]), t => t.errors.push('timeout'), t => t.responses.push(['desktop', 500, '/']),
  ]) {
    const candidate = trial()
    change(candidate)
    const report = compare([trial()], [candidate])
    assert.ok(report.errors.length)
    assert.deepEqual(report.comparisons, [])
  }
})

test('profiles remain separate and an unmatched journey is reported', () => {
  const iphone = trial(1, 200)
  iphone.settings.profile = 'iphone'
  iphone.engine = 'webkit'
  iphone.profile.scale = 3
  const extra = trial()
  extra.journey = 'history'
  const { errors, comparisons } = compare([trial(), iphone, extra], [iphone, trial()])
  assert.deepEqual(errors, ['phone/history missing candidate'])
  assert.deepEqual(comparisons.map(group => group.steps[0].metrics.duration.base.median), [80, 200])
})

test('feedback estimates remain separate from results, and excluded slide timings do not become zero', () => {
  const before = trial()
  const after = trial()
  Object.assign(before.rows[1], { firstFeedbackEstimate: 320, inputToResult: 1250, requestToSlide: 480 })
  Object.assign(after.rows[1], { firstFeedbackEstimate: 160, inputToResult: 1350, slideTimingInvalid: true })
  const { metrics } = compare([before], [after]).comparisons[0].steps[1]
  assert.equal(metrics.firstFeedbackEstimate.delta, -160)
  assert.equal(metrics.inputToResult.delta, 100)
  assert.equal(metrics.requestToSlide.delta, null)
  assert.equal(metrics.requestToSlide.candidate.n, 0)
})

test('paired changes match trial IDs and exclude missing values on either side', () => {
  const base = [trial(1, 100), trial(2, 40), trial(3, 50)]
  const candidate = [trial(3, 20), trial(2, 20), trial(1, 60)]
  base[0].rows[1].inputToResult = 100
  candidate[0].rows[1].inputToResult = 50
  const report = compare(base, candidate, { paired: true })
  assert.deepEqual(report.errors, [])
  const { metrics } = report.comparisons[0].steps[1]
  assert.deepEqual(metrics.inputToResult.paired, { median: null, n: 0, lower: 0 })
  assert.deepEqual(metrics.duration.paired, { median: -30, n: 3, lower: 3 })
  assert.ok(compare([trial(1)], [trial(2)], { paired: true }).errors.length)
  assert.ok(compare([trial(1), trial(2)], [trial(1)], { paired: true }).errors.length)
})

test('paired directory batches can each start with trial one', () => {
  const batch = (batch, duration) => ({ ...trial(1, duration), batch })
  const a = [batch(1, 40), batch(2, 80)]
  const b = [batch(2, 70), batch(1, 45)]
  const { comparisons } = compare(a, b, { paired: true })
  assert.deepEqual(comparisons[0].steps[1].metrics.duration.paired, { median: -2.5, n: 2, lower: 1 })
  assert.ok(compare(a, [b[0], b[0]], { paired: true }).errors.length)
})

test('only intentional fixture failures on their exact journey and step are expected', () => {
  for (const [journey, step] of [['calls', 'calls-screening-busy'], ['responsiveness', 'busy-send-failure']]) {
    const busy = [step, 409, '/api/rooms']
    const guest = ['calls-accept-guest', 404, '/api/rooms']
    const run = { ...trial(), journey, responses: journey === 'calls' ? [guest, guest, busy] : [busy] }
    assert.deepEqual(compare([run], [run]).errors, [])
    for (const responses of [[], [busy, busy], [[step, 409, '/api/other']], [[step, 500, '/api/rooms']],
      [['other', 409, '/api/rooms']], [busy, ['other', 404, '/api/rooms']]]) {
      assert.ok(compare([run], [{ ...run, responses }], { partial: true }).errors.length)
    }
    if (journey !== 'calls') assert.ok(compare([run], [{ ...run, responses: [guest, busy] }]).errors.length)
  }
})

test('partial scoring requires an identified next-step failure and reports the unscored suffix', () => {
  const base = { ...trial(), journey: 'sidedesert', errors: ['sidedesert-wake timeout'] }
  base.rows[1].name = 'sidedesert-night-restore'
  const candidate = { ...base, errors: [], rows: [...base.rows,
    { name: 'sidedesert-wake', duration: 30 }, { name: 'sidedesert-home', duration: 25 }] }
  assert.ok(compare([base], [candidate]).errors.length)
  const report = compare([base], [candidate], { partial: true, paired: true })
  assert.deepEqual(report.errors, [])
  assert.deepEqual(report.issues, [{ journey: 'sidedesert', profile: 'phone', side: 'base', pair: '1/1',
    error: 'sidedesert-wake timeout', unscored: ['sidedesert-wake', 'sidedesert-home'] }])
  assert.deepEqual(report.comparisons[0].steps.map(row => row.name), ['desktop', 'sidedesert-night-restore'])
  for (const errors of [[], ['sidedesert-home timeout'], ['pageerror'], ['sidedesert-wake timeout', 'pageerror']]) {
    assert.ok(compare([{ ...base, errors }], [candidate], { partial: true }).errors.length)
  }
})

test('pending guest polls can repeat through the leave step only within a completed guest flow', () => {
  const accept = ['calls-accept-guest', 404, '/api/rooms']
  const pending = ['calls-pending-guest', 404, '/api/rooms']
  const leave = ['calls-leave-pending', 404, '/api/rooms']
  const busy = ['calls-screening-busy', 409, '/api/rooms']
  const rows = ['desktop', accept[0], pending[0], leave[0], 'calls-screening-options', busy[0]]
    .map(name => ({ name, duration: 1500 }))
  const run = { ...trial(), journey: 'calls', rows, responses: [accept, pending, leave, busy] }
  const candidate = { ...run, responses: [accept, accept, leave, busy] }
  assert.deepEqual(compare([run], [candidate], { paired: true }).errors, [])
  for (const responses of [
    [leave, busy], [accept, leave, pending, busy], [accept, busy, leave], [accept, leave],
    [accept, [leave[0], 404, '/api/other'], busy], [accept, [leave[0], 500, '/api/rooms'], busy],
    [accept, leave, ['calls-screening-options', 404, '/api/rooms'], busy],
  ]) {
    assert.ok(compare([run], [{ ...run, responses }], { partial: true }).errors.length)
  }
  const incomplete = { ...run, rows: rows.filter(row => row.name !== 'calls-screening-options') }
  assert.ok(compare([incomplete], [incomplete], { partial: true }).errors.length)
})
