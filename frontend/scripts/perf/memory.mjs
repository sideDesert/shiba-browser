import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

const groups = ['total', 'renderer', 'gpu', 'browser', 'other']
const bytes = value => Number.isSafeInteger(value) && value >= 0 ? value : null

function kilobytes(source, field) {
  const row = source.split('\n').find(line => line.startsWith(field + ':'))
  if (!row || !row.endsWith(' kB')) return null
  return bytes(Number.parseInt(row.slice(field.length + 1), 10) * 1024)
}

export function linuxBytes(status, rollup = '') {
  const clean = kilobytes(rollup, 'Private_Clean')
  const dirty = kilobytes(rollup, 'Private_Dirty')
  return {
    rssBytes: kilobytes(status, 'VmRSS') ?? kilobytes(rollup, 'Rss'),
    pssBytes: kilobytes(rollup, 'Pss'),
    swapPssBytes: kilobytes(rollup, 'SwapPss'),
    privateBytes: clean === null || dirty === null ? null : clean + dirty,
  }
}

async function linux(ids, detail) {
  return new Map(await Promise.all(ids.map(async id => {
    const read = file => readFile('/proc/' + id + '/' + file, 'utf8').catch(() => '')
    const [status, rollup] = await Promise.all([read('status'), detail ? read('smaps_rollup') : ''])
    return [id, linuxBytes(status, rollup)]
  })))
}

const windowsCommand = [
  'while ($null -ne ($line = [Console]::ReadLine())) {',
  '  $rows = foreach ($key in $line.Split(",")) {',
  '    $item = $null',
  '    try {',
  '      $item = [Diagnostics.Process]::GetProcessById([int]$key)',
  '      "{0},{1},{2}" -f $item.Id,$item.WorkingSet64,$item.PrivateMemorySize64',
  '    } catch {} finally { if ($item) { $item.Dispose() } }',
  '  }',
  '  [Console]::WriteLine(($rows -join "|"))',
  '}',
].join('\n')

export function windowsBytes(line) {
  const result = new Map()
  for (const entry of line.split('|')) {
    const values = entry.split(',')
    if (values.length !== 3 || !values.every(Boolean)) continue
    const [id, rss, committed] = values.map(Number)
    result.set(id, { rssBytes: bytes(rss), pssBytes: null, swapPssBytes: null, privateBytes: bytes(committed) })
  }
  return result
}

function windows() {
  const executable = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const helper = spawn(executable, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', windowsCommand], {
    windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
  })
  let pending
  let stopped = false
  function finish(line) {
    if (pending) pending(windowsBytes(line))
    pending = undefined
  }
  function stop() {
    if (stopped) return
    stopped = true
    finish('')
    helper.stdin.destroy()
    helper.kill()
  }
  helper.on('error', stop)
  helper.on('close', stop)
  helper.stdin.on('error', stop)
  createInterface({ input: helper.stdout }).on('line', finish).on('error', stop)
  return {
    stop,
    async read(ids) {
      if (stopped || !ids.length) return new Map()
      const timeout = setTimeout(stop, 5000)
      try {
        return await new Promise(resolve => {
          pending = resolve
          helper.stdin.write(ids.join(',') + '\n')
        })
      } finally {
        clearTimeout(timeout)
      }
    },
  }
}

function summarizeGroup(rows) {
  const sum = field => rows.length && rows.every(row => Number.isFinite(row[field]))
    ? rows.reduce((n, row) => n + row[field], 0) : null
  const pssBytes = sum('pssBytes')
  const swapPssBytes = sum('swapPssBytes')
  const pssWithSwapBytes = pssBytes === null || swapPssBytes === null ? null : pssBytes + swapPssBytes
  return { processes: rows.length, rssBytes: sum('rssBytes'), pssBytes, swapPssBytes, pssWithSwapBytes, privateBytes: sum('privateBytes') }
}

export async function processMemory(processes, read, detail) {
  const types = new Map()
  for (const { id, type } of processes) {
    if (!Number.isInteger(id) || id <= 0 || id > 2147483647) continue
    const role = String(type).toLowerCase()
    types.set(id, ['renderer', 'gpu', 'browser'].includes(role) ? role : 'other')
  }
  const records = await read([...types.keys()], detail)
  const rows = [...types].map(([id, role]) => ({ role, ...records.get(id) }))
  return Object.fromEntries(groups.map(name => [
    name, summarizeGroup(name === 'total' ? rows : rows.filter(r => r.role === name)),
  ]))
}

function peaks() {
  return { polls: 0, ...Object.fromEntries(groups.map(name => [name, { rssBytes: null, samples: 0 }])) }
}

export function recordPeak(peak, measurements) {
  peak.polls++
  if (!measurements) return
  for (const name of groups) {
    const rss = measurements[name].rssBytes
    if (rss === null) continue
    const current = peak[name]
    current.rssBytes = Math.max(current.rssBytes ?? 0, rss)
    current.samples++
  }
}

export function surfaceEstimates() {
  const images = new Map()
  for (const image of document.images) {
    const src = image.currentSrc || image.src
    if (!src || !image.naturalWidth || !image.naturalHeight) continue
    images.set(src, Math.max(images.get(src) ?? 0, image.naturalWidth * image.naturalHeight * 4))
  }
  const canvases = document.querySelectorAll('canvas')
  const videos = document.querySelectorAll('video')
  return {
    images: images.size,
    imageRgbaBytes: [...images.values()].reduce((a, b) => a + b, 0),
    canvases: canvases.length,
    canvasRgbaBytes: Array.from(canvases).reduce((sum, c) => sum + c.width * c.height * 4, 0),
    videos: videos.length,
    videoFrameRgbaBytes: Array.from(videos).reduce((sum, v) => sum + v.videoWidth * v.videoHeight * 4, 0),
  }
}

async function pageMemory(page, target) {
  const send = name => target ? target.send(name).catch(() => null) : null
  const [heap, dom, estimates] = await Promise.all([
    send('Runtime.getHeapUsage'), send('Memory.getDOMCounters'), page.evaluate(surfaceEstimates).catch(() => null),
  ])
  const js = heap && {
    usedBytes: bytes(heap.usedSize), totalBytes: bytes(heap.totalSize),
    embedderBytes: bytes(heap.embedderHeapUsedSize), backingBytes: bytes(heap.backingStorageSize),
  }
  return { js, dom, estimates }
}

export async function observeMemory(page, { intervalMs = 250 } = {}) {
  if (!Number.isSafeInteger(intervalMs) || intervalMs < 100) throw Error('Memory interval must be at least 100 ms')
  const platform = process.platform
  const browser = page.context().browser()
  const chromium = browser.browserType().name() === 'chromium'
  const system = chromium ? await browser.newBrowserCDPSession().catch(() => null) : null
  const target = chromium ? await page.context().newCDPSession(page).catch(() => null) : null
  const helper = system && platform === 'win32' && process.env.SystemRoot ? windows() : null
  const read = helper ? helper.read : platform === 'linux' ? linux : null
  const peak = peaks()
  let stepPeak = peaks()
  let timer
  let pending
  let stopped = false

  async function capture(detail) {
    if (!system || !read) return Object.fromEntries(groups.map(name => [name, null]))
    const info = await system.send('SystemInfo.getProcessInfo').catch(() => null)
    const measurements = info && Array.isArray(info.processInfo) ? await processMemory(info.processInfo, read, detail) : null
    recordPeak(peak, measurements)
    recordPeak(stepPeak, measurements)
    return measurements ?? Object.fromEntries(groups.map(name => [name, null]))
  }

  function schedule() {
    if (stopped || !system || !read) return
    timer = setTimeout(() => {
      pending = capture(false).finally(schedule)
    }, intervalMs)
    timer.unref()
  }

  async function boundary(name) {
    clearTimeout(timer)
    await pending
    clearTimeout(timer)
    const [processes, pageStats] = await Promise.all([capture(true), pageMemory(page, target)])
    const result = { name, ...processes, ...pageStats, peak: stepPeak }
    stepPeak = peaks()
    schedule()
    return result
  }

  await capture(false)
  schedule()
  return {
    sample: boundary,
    async stop() {
      stopped = true
      try {
        const end = await boundary('end')
        return {
          platform, intervalMs, peak, end,
          notes: [
            'Byte counts cover local Chromium processes reported by CDP. Missing or incomplete groups are null.',
            'Sampled RSS sums can count shared pages multiple times. Peaks use simultaneous sums and may miss brief spikes.',
            'Linux RSS uses VmRSS. PSS, SwapPss and private clean plus dirty resident pages use smaps_rollup at boundaries.',
            'Windows RSS uses working set. Windows private bytes are private committed memory. GPU process RSS does not measure dedicated VRAM.',
            'JS and DOM use page CDP counters. Estimates assume one RGBA8 surface per DOM canvas, distinct loaded image URL at natural size and video frame.',
            'Estimates exclude CSS images, hidden browser caches, extra buffers and offscreen surfaces. Do not add them to RSS.',
          ],
        }
      } finally {
        if (helper) helper.stop()
        for (const session of [system, target]) if (session) await session.detach().catch(() => {})
      }
    },
  }
}
