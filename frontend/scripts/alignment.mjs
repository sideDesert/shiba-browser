import { writeFile } from 'node:fs/promises'
import sharp from 'sharp'

export function measure(boxes, rules) {
  function read(ref) {
    if (typeof ref === 'number') return ref
    const [name, key] = ref.split('.')
    const value = boxes[name] && boxes[name][key]
    if (!Number.isFinite(value)) throw new Error('Missing measurement: ' + ref)
    return value
  }
  return rules.map(([actual, expected, tolerance = 0.25]) => {
    const delta = read(actual) - read(expected)
    return { actual, expected, delta, tolerance, pass: Math.abs(delta) <= tolerance }
  })
}

function rect(x, y, width, height) {
  return { x, y, width, height, right: x + width, bottom: y + height, cx: x + width / 2, cy: y + height / 2 }
}

export function inkBounds(image, hidden, box, scale) {
  const { width, height, channels } = image.info
  let left = width,
    top = height,
    right = -1,
    bottom = -1
  for (let y = Math.max(0, Math.floor(box.y * scale)); y < Math.min(height, Math.ceil(box.bottom * scale)); y++) {
    for (let x = Math.max(0, Math.floor(box.x * scale)); x < Math.min(width, Math.ceil(box.right * scale)); x++) {
      const i = (y * width + x) * channels
      if ([0, 1, 2].every((c) => Math.abs(image.data[i + c] - hidden.data[i + c]) < 24)) continue
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
  }
  if (right < left) throw new Error('No visible icon pixels in ' + JSON.stringify(box))
  return rect(left / scale, top / scale, (right + 1 - left) / scale, (bottom + 1 - top) / scale)
}

export const toolbar = {
  root: '.chat-inbox-toolbar',
  icons: ['friends'],
  elements: {
    direct: '[role="radio"]:has-text("Direct")',
    group: '[role="radio"]:has-text("Groups")',
    search: '.shiba-search',
    filters: '.shiba-segments',
    friends: 'button[aria-label="Find friends"]',
  },
  rules: [
    ['direct.textOverflow', 0],
    ['group.textOverflow', 0],
    ['search.x', 'filters.x'],
    ['search.right', 'friends.right'],
    ['search.height', 'filters.height'],
    ['filters.cy', 'friends.cy'],
    ['filters.height', 'friends.height'],
    ['friendsInk.cx', 'friends.cx', 0.5],
    ['friendsInk.cy', 'friends.cy', 0.5],
  ],
}

const corners = ['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight']

export function composer(reply) {
  return {
    root: '.room-chat-footer',
    elements: {
      field: '.shiba-input-action',
      send: '.room-chat-send',
      ...(reply && { reply: '.reply-preview', cancel: '.reply-preview button' }),
    },
    icons: reply ? ['send', 'cancel'] : ['send'],
    rules: [
      ...corners.flatMap((corner) => [
        ['send.radius' + corner, 'send.halfHeight'],
        ['field.radius' + corner, 'send.outerRadius'],
        ...(reply ? [['cancel.radius' + corner, 12]] : []),
      ]),
      ['field.leftInset', 12],
      ['send.rightInset', 4],
      ['send.bottomInset', 4],
      ['sendInk.cx', 'send.cx', 0.5],
      ['sendInk.cy', 'send.cy', 0.5],
      ...(reply
        ? [
            ['reply.leftInset', 0],
            ['reply.rightInset', 0],
            ['cancel.rightInset', 0],
            ['cancelInk.cx', 'cancel.cx', 0.5],
            ['cancelInk.cy', 'cancel.cy', 0.5],
            ['cancel.width', 44],
            ['reply.height', 34],
            ['cancel.height', 34],
            ['cancel.y', 'reply.y'],
            ['cancel.bottom', 'field.y'],
          ]
        : []),
    ],
  }
}

function overlay(boxes, checks, scale) {
  const { width, height, x, y } = boxes.root
  const bad = new Set(
    checks
      .filter((c) => !c.pass)
      .flatMap((c) => [c.actual, c.expected])
      .map((r) => String(r).split('.')[0]),
  )
  const guides = Object.entries(boxes).map(([key, b]) => {
    const color = bad.has(key) ? '#ff3559' : key.endsWith('Ink') ? '#ffde57' : '#39e5ed'
    return `<g stroke="${color}" stroke-width="0.65" fill="none"><rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}"/>
      <path d="M${b.cx} ${y}v${height} M${b.x} ${b.cy}h${b.width}" stroke-dasharray="2 2"/></g>`
  })
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(width * scale)}" height="${Math.round(height * scale)}" viewBox="${x} ${y} ${width} ${height}">
    <defs><pattern id="grid" x="${x}" y="${y}" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M4 0H0V4" fill="none" stroke="white" stroke-opacity=".23" stroke-width=".5"/></pattern></defs>
    <rect x="${x}" y="${y}" width="${width}" height="${height}" fill="url(#grid)"/>${guides.join('')}</svg>`)
}

const raw = (png) => sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })

function toolbarChecks(root) {
  const surface = '.shiba-search, .shiba-button, .shiba-segments'
  const bars = root.matches('.shiba-toolbar') ? [root] : [...root.querySelectorAll('.shiba-toolbar')]
  return bars.flatMap((bar, index) => {
    const controls = [...bar.querySelectorAll(surface)].filter(el =>
      el.closest('.shiba-toolbar') === bar && !el.parentElement.closest(surface) && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden')
    const field = controls.find(el => el.matches('.shiba-search'))
    if (!field) return []
    const peers = controls.filter(el => el !== field)
    if (!peers.length) throw new Error('Search toolbar missing visible actions: ' + bar.className)
    const height = field.getBoundingClientRect().height
    return peers.map((peer, i) => ({
      name: 'toolbar' + index + 'Action' + i,
      label: peer.getAttribute('aria-label') || peer.innerText,
      box: peer.getBoundingClientRect().toJSON(),
      height,
    }))
  })
}

export async function captureAlignment(page, spec, prefix) {
  const root = page.locator(spec.root + ':visible')
  await root.waitFor()
  await page.evaluate(() => document.fonts.ready)
  if (spec.elements.reply) {
    await root.locator('.reply-preview').evaluate(node => Promise.all(node.getAnimations().map(a => a.finished)))
  }
  const boxes = {}
  const icons = {}
  for (const [name, selector] of Object.entries({ root: null, ...spec.elements })) {
    const node = selector ? root.locator(selector) : root
    const bounds = await node.boundingBox()
    if (!bounds) throw new Error('Hidden element: ' + selector)
    const { x, y, width, height } = bounds
    boxes[name] = rect(x, y, width, height)
    if (selector) {
      const parent = await node.evaluate((el) => el.parentElement.getBoundingClientRect().toJSON())
      Object.assign(boxes[name], {
        leftInset: x - parent.x,
        rightInset: parent.right - x - width,
        bottomInset: parent.bottom - y - height,
      })
    }
    if (spec.rules.some(([actual]) => actual.startsWith(name + '.radius'))) {
      const radii = await node.evaluate((el, corners) => {
        const css = getComputedStyle(el)
        // CSS caps uniform corner radii at half the shorter side.
        const { width, height } = el.getBoundingClientRect()
        const limit = Math.min(width, height) / 2
        return Object.fromEntries(
          corners.map((corner) => {
            const edge = corner.startsWith('Top') ? 'Top' : 'Bottom'
            const inset = css.backgroundClip === 'padding-box' ? parseFloat(css['border' + edge + 'Width']) : 0
            return ['radius' + corner, Math.max(0, Math.min(limit, parseFloat(css['border' + corner + 'Radius'])) - inset)]
          }),
        )
      }, corners)
      Object.assign(boxes[name], radii)
      if (name === 'send') {
        boxes.send.halfHeight = height / 2
        boxes.send.outerRadius = height / 2 + boxes.send.rightInset
      }
    }
    if (spec.rules.some(([actual]) => actual === name + '.textOverflow')) {
      boxes[name].textOverflow = await node.evaluate((el) => {
        const text = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim())
        if (!text) throw new Error('Missing label in ' + el.outerHTML.slice(0, 100))
        const range = document.createRange()
        range.selectNodeContents(text)
        const label = range.getBoundingClientRect(),
          bounds = el.getBoundingClientRect()
        return Math.max(0, bounds.left + 2 - label.left, label.right + 2 - bounds.right)
      })
    }
    if (spec.icons && spec.icons.includes(name)) {
      const svg = await node.locator('svg').boundingBox()
      if (!svg) throw new Error('Hidden icon: ' + name)
      icons[name] = rect(svg.x, svg.y, svg.width, svg.height)
    }
  }
  const options = { animations: 'disabled', caret: 'hide' }
  const png = await page.screenshot({ ...options, path: prefix + '.png' })
  const scale = await page.evaluate(() => devicePixelRatio)
  if (spec.icons && spec.icons.length) {
    const hidden = await page.screenshot({
      ...options,
      style: spec.root + ' svg { visibility:hidden !important }',
    })
    const [a, b] = await Promise.all([raw(png), raw(hidden)])
    for (const [name, box] of Object.entries(icons)) boxes[name + 'Ink'] = inkBounds(a, b, box, scale)
  }
  if (boxes.reply && boxes.reply.y < boxes.root.y) {
    const { x, width, bottom } = boxes.root
    boxes.root = rect(x, boxes.reply.y, width, bottom - boxes.reply.y)
  }
  if (spec.metrics) Object.assign(boxes.root, await spec.metrics(root, boxes))
  const peers = await root.evaluate(toolbarChecks)
  const rules = [...spec.rules]
  for (const { name, label, box, height } of peers) {
    boxes[name] = { ...rect(box.x, box.y, box.width, box.height), label }
    rules.push([name + '.height', height])
  }
  const checks = measure(boxes, rules)
  const { x, y, width, height } = boxes.root
  const area = {
    left: Math.round(x * scale),
    top: Math.round(y * scale),
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  }
  const crop = await sharp(png).extract(area).png().toBuffer()
  await writeFile(prefix + '.crop.png', crop)
  await sharp(crop)
    .composite([{ input: overlay(boxes, checks, scale) }])
    .toFile(prefix + '.grid.png')
  const report = { prefix, scale, selectors: spec.elements, boxes, checks }
  await writeFile(prefix + '.json', JSON.stringify(report, null, 2))
  return report
}

export function shortcuts(mobile) {
  const elements = {}
  const rules = []
  const apps = ['Rooms', 'Chat', 'Cinema', 'Friends', 'Settings']
  for (const app of apps) {
    const button = 'button[aria-label="Open ' + app + '"]'
    elements[app] = button
    elements[app + 'Icon'] = button + ' > .desk-icon'
    elements[app + 'Label'] = button + ' > span:last-child'
    rules.push([app + 'Icon.cx', app + '.cx'], [app + 'Label.cx', app + '.cx'],
      [app + 'Icon.height', mobile ? 26 : 48], [app + '.overflow', 0], [app + '.overlap', 0])
  }
  return {
    root: 'nav[aria-label="Desktop shortcuts"]', elements, rules,
    metrics(_, boxes) {
      for (const [index, app] of apps.entries()) {
        const button = boxes[app], icon = boxes[app + 'Icon'], label = boxes[app + 'Label']
        const next = apps[index + 1]
        button.overflow = Math.max(0, button.y - icon.y, label.bottom - button.bottom,
          button.x - label.x, label.right - button.right)
        button.overlap = Math.max(0, icon.bottom - label.y,
          !next ? 0 : mobile ? button.right - boxes[next].x : label.bottom - boxes[next + 'Icon'].y)
      }
    },
  }
}

export const rooms = {
  root: '.rooms-app-toolbar',
  elements: {
    search: '.shiba-search',
    invite: '.shiba-action-group button:first-child',
    create: '.shiba-action-group button:last-child',
  },
  rules: [
    ['search.x', 'root.x'],
    ['invite.cy', 'create.cy'],
    ['search.height', 'invite.height'],
    ['invite.height', 'create.height'],
  ],
}

export const cinema = {
  root: '.cinema-toolbar',
  elements: { search: '.shiba-search', action: 'button:has-text("Return to screening")' },
  rules: [['action.textOverflow', 0], ['action.rightInset', 0], ['search.leftInset', 0]],
}

export const friends = {
  root: '.people-settings .settings-pane',
  elements: { heading: '.friends-heading', search: '.shiba-search', icon: '.shiba-search-icon' },
  rules: [
    ['heading.x', 'search.x'],
    ['icon.cy', 'search.cy'],
    ['search.leftInset', 12],
  ],
}

export async function compareCrop(before, after, output) {
  const [a, b] = await Promise.all([raw(before), raw(after)])
  const { width, height, channels } = b.info
  if (a.info.width !== width || a.info.height !== height)
    return { resized: true, before: [a.info.width, a.info.height], after: [width, height] }
  let changed = 0
  for (let i = 0; i < b.data.length; i += channels) {
    if ([0, 1, 2].some((c) => Math.abs(a.data[i + c] - b.data[i + c]) > 12)) {
      changed++
      b.data.set([255, 35, 80], i)
    }
  }
  if (changed) await sharp(b.data, { raw: { width, height, channels } }).png().toFile(output)
  return { changed, pixels: width * height, diff: changed ? output : undefined }
}
