import { percentile } from './measure.mjs'

const roomActions = new Set([
  'session', 'rooms', 'history', 'members', 'events', 'send', 'receipts', 'invitations', 'invite', 'join', 'create',
  'direct-history', 'direct-send', 'read-message', 'delete-message', 'edit-message', 'call', 'moderation',
  'start-call', 'end-call', 'join-call', 'leave-call', 'mute', 'unmute', 'kick', 'start-browser', 'stop-browser',
  'regenerate-invite', 'update-room', 'leave-room', 'delete-room', 'add-friends', 'ban-member', 'remove-member',
  'promote-member', 'demote-member',
])
const assetTypes = new Set(['Document', 'Stylesheet', 'Script', 'Font', 'Media', 'Image', 'Manifest'])
const methods = new Set(['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'])
const encodings = new Set(['identity', 'gzip', 'br', 'deflate', 'zstd'])

export function endpoint(url, origin, type) {
  if (url.origin !== origin) return 'external'
  const query = url.searchParams
  switch (url.pathname) {
    case '/api/rooms': {
      const action = query.get('action')
      return 'rooms.' + (roomActions.has(action) ? action : 'other')
    }
    case '/api/notifications':
      if (query.has('push')) return 'notifications.push'
      return query.has('panel') ? 'notifications.panel' : 'notifications'
    case '/api/friends': return query.has('q') ? 'friends.search' : 'friends'
    case '/api/lounge-icons': return 'lounge-icons'
    case '/api/attachments': return 'attachments'
    case '/api/pictures': return 'pictures'
    case '/api/profile': return 'profile'
    default: return url.pathname.startsWith('/api/') ? 'api.other' : 'asset.' + (assetTypes.has(type) ? type : 'other')
  }
}

function header(headers, key) {
  for (const [name, value] of Object.entries(headers ?? {})) if (name.toLowerCase() === key) return String(value)
}

function length(headers) {
  const size = Number(header(headers, 'content-length'))
  return Number.isSafeInteger(size) && size >= 0 ? size : null
}

function readResponse(entry, response, at, extra) {
  const { timing } = response
  const start = timing && timing.receiveHeadersStart >= 0 ? timing.requestTime + timing.receiveHeadersStart / 1000 : undefined
  entry.firstByte = start >= entry.at && start <= at ? start : at
  const headersEnd = timing && timing.receiveHeadersEnd >= 0 ? timing.requestTime + timing.receiveHeadersEnd / 1000 : undefined
  entry.headers = headersEnd >= entry.firstByte && headersEnd <= at ? headersEnd : at
  entry.status = response.status
  entry.extra = extra
  entry.length = length(response.headers)
  const encoding = (header(response.headers, 'content-encoding') ?? 'identity').toLowerCase()
  entry.encoding = encodings.has(encoding) ? encoding : 'other'
  if (response.fromServiceWorker) entry.cache = 'worker'
  else if (response.fromDiskCache) entry.cache = 'disk'
  else if (response.fromPrefetchCache) entry.cache = 'prefetch'
}

function bodyTiming(entries, entry) {
  const candidates = entries.get(entry.url)
  if (!candidates || entry.outcome !== 'finished') return
  let index = -1
  let distance = Infinity
  for (let i = 0; i < candidates.length; i++) {
    const timing = candidates[i]
    const gap = Math.abs(timing.start - entry.wall)
    if (gap < distance && gap <= 100 && (!entry.decoded || timing.decoded === entry.decoded)) {
      index = i
      distance = gap
    }
  }
  if (index >= 0) return candidates.splice(index, 1)[0]
}

function sizes(entry, timing, extra) {
  const finished = entry.outcome === 'finished'
  const revalidated = entry.status === 304
  const cached = entry.cache !== 'network' && !revalidated
  const empty = entry.method === 'HEAD' || [204, 205].includes(entry.status)
  const decodedBytes = !finished ? null : empty ? 0 : timing ? timing.decoded : entry.decoded
  let encodedBytes = null
  if (finished) {
    if (empty || cached || revalidated) encodedBytes = 0
    else if (timing && timing.encoded) encodedBytes = timing.encoded
    else if (entry.length !== null) encodedBytes = entry.length
    else if (entry.encoding === 'identity') encodedBytes = decodedBytes
    else if (entry.encoded > 0) encodedBytes = entry.encoded
  }
  const headersBytes = cached ? 0 : extra ? extra.headersBytes : null
  const transferBytes = cached ? 0 : revalidated && headersBytes !== null ? headersBytes : entry.transfer
  const uploadBytes = extra && extra.uploadBytes !== null ? extra.uploadBytes : entry.upload
  return { decodedBytes, encodedBytes, headersBytes, transferBytes, uploadBytes }
}

const ms = seconds => Math.round(seconds * 10000) / 10

function waterfall(entries, resources, extras) {
  const timings = new Map()
  for (const resource of resources) {
    if (!timings.has(resource.url)) timings.set(resource.url, [])
    timings.get(resource.url).push(resource)
  }
  const seen = new Map()
  let active = []
  entries.sort((a, b) => a.at - b.at)
  return entries.map((entry, index) => {
    const { at, end, method, endpoint, step, api, outcome, encoding } = entry
    const extra = entry.extra && extras.has(entry.id) ? extras.get(entry.id).shift() : null
    if (extra && extra.status) entry.status = extra.status
    if (entry.status === 304) entry.cache = 'revalidated'
    const valid = t => Number.isFinite(t) && t >= at && (end === null || t <= end)
    const relative = t => valid(t) ? ms(t - entries[0].at) : null
    active = active.filter(item => item.end === null || item.end > at)
    const sameKind = active.filter(item => item.api === api)
    const key = method === 'GET' || method === 'HEAD' ? method + ' ' + entry.url : null
    const repeatOf = key ? seen.get(key) ?? null : null
    const duplicate = key && active.findLast(item => item.key === key)
    const id = index + 1
    if (key) seen.set(key, id)
    active.push({ id, key, end, api })
    return {
      id, step, api, method, endpoint, outcome, encoding, status: entry.status, cache: entry.cache,
      startMs: relative(at), headersMs: relative(entry.headers), endMs: relative(end),
      ttfbMs: valid(entry.firstByte) ? ms(entry.firstByte - at) : null,
      durationMs: end !== null && end >= at ? ms(end - at) : null,
      repeatOf, duplicateOf: duplicate ? duplicate.id : null,
      concurrent: active.length, concurrentKind: sameKind.length + 1,
      ...sizes(entry, bodyTiming(timings, entry), extra),
    }
  })
}

function counts(rows, field) {
  const result = new Map()
  for (const row of rows) {
    const key = row[field] ?? 'unknown'
    result.set(key, (result.get(key) ?? 0) + 1)
  }
  return Object.fromEntries(result)
}

function distribution(rows, field) {
  const values = rows.map(row => row[field]).filter(Number.isFinite)
  return { n: values.length, p50: percentile(values, .5), p95: percentile(values, .95),
    p99: percentile(values, .99), max: percentile(values, 1) }
}

export function trafficStats(rows, all = false) {
  const completed = rows.filter(row => row.outcome === 'finished')
  const concurrency = rows.map(row => all ? row.concurrent : row.concurrentKind)
  const bytes = {}
  const observations = {}
  for (const name of ['decodedBytes', 'encodedBytes', 'headersBytes', 'transferBytes', 'uploadBytes']) {
    const values = rows.map(row => row[name]).filter(Number.isFinite)
    observations[name] = values.length
    bytes[name] = values.length ? values.reduce((a, b) => a + b, 0) : null
  }
  return {
    requests: rows.length, outcomes: counts(rows, 'outcome'), statuses: counts(rows, 'status'),
    cache: counts(rows, 'cache'), encodings: counts(rows, 'encoding'),
    repeats: rows.filter(row => row.repeatOf !== null).length,
    duplicates: rows.filter(row => row.duplicateOf !== null).length,
    overlapping: concurrency.filter(n => n > 1).length,
    maxConcurrent: concurrency.reduce((a, b) => Math.max(a, b), 0),
    ...bytes, observations, ttfbMs: distribution(completed, 'ttfbMs'), durationMs: distribution(completed, 'durationMs'),
  }
}

function grouped(rows, key) {
  const groups = new Map()
  for (const row of rows) {
    const name = key(row)
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name).push(row)
  }
  return Object.fromEntries([...groups].map(([name, items]) => [name, trafficStats(items)]))
}

export function summarizeTraffic(rows) {
  const api = rows.filter(row => row.api)
  const assets = rows.filter(row => !row.api)
  return {
    summary: { all: trafficStats(rows, true), api: trafficStats(api), assets: trafficStats(assets) },
    endpoints: grouped(api, row => row.method + ' ' + row.endpoint),
    steps: grouped(api, row => row.step),
  }
}

function resourceTimings() {
  return [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')]
    .filter(e => e.name.startsWith(location.origin + '/'))
    .map(e => ({ url: e.name, start: performance.timeOrigin + e.startTime, encoded: e.encodedBodySize, decoded: e.decodedBodySize }))
}

export async function observeTraffic(page, origin, step) {
  const client = await page.context().newCDPSession(page)
  const entries = []
  const requests = new Map()
  const extras = new Map()
  const uploads = new Map()
  function append(map, id, value) {
    if (!map.has(id)) map.set(id, [])
    map.get(id).push(value)
  }
  client.on('Network.requestWillBeSentExtraInfo', ({ requestId, headers }) => append(uploads, requestId, length(headers)))
  client.on('Network.responseReceivedExtraInfo', ({ requestId, statusCode, headersText }) => {
    append(extras, requestId, { status: statusCode, headersBytes: headersText ? Buffer.byteLength(headersText, 'latin1') : null })
  })
  client.on('Network.requestWillBeSent', ({ requestId, request, timestamp, wallTime, type, redirectResponse, redirectHasExtraInfo }) => {
    const previous = requests.get(requestId)
    if (previous && redirectResponse) {
      readResponse(previous, redirectResponse, timestamp, redirectHasExtraInfo)
      previous.end = timestamp
      previous.outcome = 'redirect'
      previous.transfer = redirectResponse.encodedDataLength
    }
    requests.delete(requestId)
    if (!request.url.startsWith(origin + '/')) return
    const url = new URL(request.url)
    const entry = {
      id: requestId, at: timestamp, wall: wallTime * 1000, url: request.url,
      endpoint: endpoint(url, origin, type), api: url.pathname.startsWith('/api/'), step: step(),
      method: methods.has(request.method) ? request.method : 'other',
      upload: length(request.headers) ?? (request.hasPostData ? null : 0),
      outcome: 'pending', cache: 'network', status: null, encoding: null, end: null,
      transfer: null, decoded: 0, encoded: 0, length: null,
    }
    entries.push(entry)
    requests.set(requestId, entry)
  })
  function watch(event, read) {
    client.on('Network.' + event, data => {
      const entry = requests.get(data.requestId)
      if (entry) read(entry, data)
    })
  }
  watch('requestServedFromCache', entry => { entry.cache = 'memory' })
  watch('responseReceived', (entry, event) => readResponse(entry, event.response, event.timestamp, event.hasExtraInfo))
  watch('dataReceived', (entry, event) => {
    entry.decoded += event.dataLength
    entry.encoded += event.encodedDataLength
  })
  watch('loadingFailed', (entry, event) => {
    entry.end = event.timestamp
    entry.outcome = event.canceled ? 'canceled' : 'failed'
  })
  watch('loadingFinished', (entry, event) => {
    entry.end = event.timestamp
    entry.transfer = event.encodedDataLength
    entry.outcome = 'finished'
  })
  await client.send('Network.enable', { maxPostDataSize: 0 })
  return {
    async stop() {
      const resources = await page.evaluate(resourceTimings).catch(() => [])
      await client.detach().catch(() => {})
      for (const [id, values] of extras) {
        const sizes = uploads.get(id) ?? []
        values.forEach((value, index) => { value.uploadBytes = sizes[index] ?? null })
      }
      const rows = waterfall(entries, resources, extras)
      return { ...summarizeTraffic(rows), waterfall: rows }
    },
  }
}
