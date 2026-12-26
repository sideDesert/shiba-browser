import assert from 'node:assert/strict'
import test from 'node:test'
import { cadence, summarize } from '../scripts/perf/measure.mjs'

function measure(overrides = {}) {
  return summarize({
    name: 'settings-open', start: 100, end: 1500, actionEnd: 680,
    frames: [], inputs: [], signals: [], events: [], tasks: [], longFrames: [], resources: [], supported: [],
    ...overrides,
  })
}

test('input to result excludes automation before input and the settling wait after the action', () => {
  const result = measure({
    inputs: [[200, 'pointerdown', 232], [260, 'click', 264]],
    frames: [[215, 200], [251, 230], [310, 300], [450, 440]],
    signals: [[295, 'panel-mounted'], [305, 'moving-open'], [325, 'shutter-start'], [620, 'settled-open']],
  })
  assert.equal(result.duration, 1400)
  assert.equal(result.fromInput, 1300)
  assert.equal(result.inputToResult, 480)
  assert.equal(result.inputToHandler, 32)
  assert.equal(result.firstFrameCallback, 51)
  assert.equal(result.clickToMount, 35)
  assert.equal(result.clickToMotion, 45)
  assert.equal(result.clickToSlide, 65)
  assert.equal(result.clickToReady, 360)
  assert.equal(result.inputToReady, 420)
  assert.equal(result.motion.callbacks, 2)
  assert.equal(result.travel.callbacks, 1)
})

test('missing input, action completion, frame callback and observer samples stay distinguishable from zero', () => {
  const idle = measure({ name: 'idle' })
  for (const key of ['firstInputAt', 'inputToResult', 'inputToHandler', 'firstFrameCallback', 'fromInput',
    'worstInteraction', 'interactionP95', 'longestInputDelay', 'longestProcessing', 'longestPresentation',
    'longTasks', 'blocking', 'worstTask', 'longFrames', 'worstFrame']) {
    assert.equal(idle[key], null, key)
  }
  const inputs = [[220, 'keydown', 220]]
  const typed = measure({ inputs, frames: [[210, 205]], actionEnd: undefined, supported: ['longtask', 'long-animation-frame'] })
  assert.equal(typed.inputToHandler, 0)
  assert.equal(typed.firstFrameCallback, null)
  assert.equal(typed.inputToResult, null)
  assert.equal(typed.longTasks, 0)
  assert.equal(typed.blocking, 0)
  assert.equal(typed.longFrames, 0)
  assert.equal(measure({ inputs, actionEnd: 219 }).inputToResult, null)
  assert.equal(measure({ inputs, actionEnd: 220 }).inputToResult, 0)
})

test('shutter metrics require a click followed by movement and settlement, with slide timing checked separately', () => {
  const inputs = [[200, 'click', 206]]
  const move = [300, 'moving-open']
  const settle = [600, 'settled-open']
  for (const sample of [
    { inputs: [[180, 'pointerdown', 188]], signals: [move, settle] },
    { inputs, signals: [move] },
    { inputs, signals: [[180, 'moving-open'], settle] },
    { inputs, signals: [[280, 'settled-open'], move] },
  ]) {
    const result = measure(sample)
    assert.equal(result.clickToReady, undefined)
    assert.equal(result.inputToReady, undefined)
    assert.equal(result.motion, undefined)
  }
  for (const time of [199, 601]) {
    const result = measure({ inputs, signals: [move, settle, [time, 'shutter-start']] })
    assert.equal(result.clickToReady, 400)
    assert.equal(result.clickToSlide, undefined)
    assert.equal(result.travel, undefined)
  }
})

test('event timing uses one maximum per interaction and the nearest rank across interactions', () => {
  const events = Array.from({ length: 19 }, (_, index) => [200 + index * 40, 24, 'keydown', index + 1, 4, 12])
  events.push([1100, 104, 'pointerdown', 20, 30, 18], [1120, 80, 'click', 20, 10, 40])
  const result = measure({ events, supported: ['event'] })
  assert.equal(result.interactionCount, 20)
  assert.equal(result.interactionP95, 24)
  assert.equal(result.worstInteraction, 104)
  assert.equal(result.longestInputDelay, 30)
  assert.equal(result.longestProcessing, 40)
  assert.equal(result.longestPresentation, 56)
  assert.equal(measure({ events: [[220, 16, 'keydown', 1, 7, 11]], supported: ['event'] }).longestPresentation, 0)
})

test('callback gaps include both clipped boundaries and use strict stall thresholds', () => {
  assert.deepEqual(cadence([[100], [150], [250], [351], [400]], 100, 400), {
    callbacks: 3, gapP95: 101, worstGap: 101, gapsOver50: 2, gapsOver100: 1,
  })
  assert.deepEqual(cadence([], 100, 260), {
    callbacks: 0, gapP95: 160, worstGap: 160, gapsOver50: 1, gapsOver100: 1,
  })
})

test('animation request, timeline, ready callback, DOM settlement and action evidence are separate', () => {
  const inputs = [[180, 'pointerdown', 195], [200, 'click', 206]]
  const signals = [
    [250, 'shutter-requested'], [300, 'moving-close'], [470, 'shutter-ready'], [420, 'shutter-start'], [600, 'settled-close'],
  ]
  const result = measure({ inputs, signals })
  assert.equal(result.inputToRequest, 70)
  assert.equal(result.requestToSlide, 170)
  assert.equal(result.inputToSlide, 240)
  assert.equal(result.inputToAnimationReady, 290)
  assert.equal(result.inputToReady, 420)
  assert.equal(result.inputToResult, 500)
  assert.equal(result.slideTimingInvalid, false)
  assert.equal(measure({ inputs, actionEnd: 190 }).inputToResult, null)
  assert.equal(measure({ inputs, actionEnd: 1501 }).inputToResult, null)
})

test('backdated or impossible shutter starts never score as fast slides', () => {
  const inputs = [[200, 'click', 206]]
  const signals = [
    [180, 'panel-mounted'], [250, 'shutter-requested'], [300, 'moving-open'], [470, 'shutter-ready'], [600, 'settled-open'],
  ]
  for (const time of [99, 225, 249, 471, 601]) {
    const result = measure({ inputs, signals: [...signals, [time, 'shutter-start']] })
    assert.equal(result.slideTimingInvalid, true)
    assert.equal(result.clickToSlide, undefined)
    assert.equal(result.inputToSlide, undefined)
    assert.equal(result.requestToSlide, undefined)
    assert.equal(result.travel, undefined)
    assert.equal(result.clickToMount, undefined)
    assert.equal(result.inputToAnimationReady, 270)
    assert.equal(result.inputToReady, 400)
  }
  const valid = measure({ inputs, signals: [...signals, [250, 'shutter-start']] })
  assert.equal(valid.requestToSlide, 0)
  assert.equal(measure({ inputs, signals }).slideTimingInvalid, false)
})

test('interrupted and mismatched motions have no single journey duration', () => {
  const inputs = [[200, 'click', 206]]
  const move = [300, 'moving-open']
  const settle = [600, 'settled-open']
  for (const signals of [
    [move, [600, 'settled-close']],
    [move, [450, 'moving-close'], settle],
    [move, settle, [700, 'settled-close']],
    [move, [1600, 'settled-open']],
    [[201, 'moving-open'], settle],
  ]) assert.equal(measure({ inputs, signals }).inputToReady, undefined)
})

test('presentation estimates follow the triggering input through late delivery, without substituting another key', () => {
  const inputs = [[200, 'keydown', 202], [210, 'input', 211], [610, 'keydown', 613], [620, 'input', 620]]
  const events = [
    [610, 1000, 'keydown', 2, 3, 5],
    [200, 72, 'keypress', 1, 12, 10],
    [1500, 800, 'keydown', 3, 10, 10],
    [99, 2200, 'keydown', 4, 1, 1],
  ]
  const before = measure({ inputs, events })
  assert.equal(before.interactionCount, 2)
  assert.equal(before.firstFeedbackEstimate, null)
  assert.equal(before.lastKeyFeedbackEstimate, 1000)
  assert.equal(before.inputToLastPresentation, 1410)
  assert.equal(before.inputToResult, 480)
  assert.equal(before.lastKeyToResult, 70)
  assert.equal(before.fromInput, 1300)
  const after = measure({ inputs, events: [...events, [200, 64, 'keydown', 1, 2, 10]] })
  assert.equal(after.firstFeedbackEstimate, 64)
  assert.equal(after.inputToLastPresentation, 1410)
  assert.equal(measure({ inputs }).inputToLastPresentation, null)
})

test('blocking attributed to input excludes previous work and clips overlapping tasks', () => {
  const inputs = [[400, 'click', 470]]
  const tasks = [[110, 100], [300, 170], [600, 90], [1400, 180]]
  const result = measure({ inputs, tasks, supported: ['longtask'] })
  assert.equal(result.blocking, 340)
  assert.equal(result.inputBlocking, 160)
  assert.equal(measure({ inputs }).inputBlocking, null)
  assert.equal(measure({ inputs, supported: ['longtask'] }).inputBlocking, 0)
})
