export function inspectControls({ owners, slots = {}, styles, targets = {} }) {
  const found = [],
    seen = new Map()
  const focused = document.querySelector('.desk-window[data-focused="true"]')
  const round = (n) => Math.round(n * 100) / 100
  const box = (el) => {
    const { x, y, width, height, right, bottom } = el.getBoundingClientRect()
    return { x, y, width, height, right, bottom, cx: x + width / 2, cy: y + height / 2 }
  }
  const visible = (el) => {
    const b = box(el)
    if (!b.width || !b.height || b.bottom <= 0 || b.right <= 0 || b.y >= innerHeight || b.x >= innerWidth)
      return false
    if (el.closest('[hidden],[inert]') || getComputedStyle(el).visibility !== 'visible') return false
    const win = el.closest('.desk-window')
    if (win && focused && win !== focused) return false
    for (let p = el; p; p = p.parentElement) if (getComputedStyle(p).opacity === '0') return false
    const target = document.elementFromPoint(b.cx, b.cy)
    return !!target && (el.contains(target) || target.contains(el) || el.contains(document.activeElement))
  }
  const candidates = new Map()
  function source(el, prop) {
    if (!candidates.has(prop)) candidates.set(prop, styles.filter(style =>
      style.properties.some(name => name.includes(prop) || prop.includes(name))).reverse())
    const matches = []
    for (const { location, selector } of candidates.get(prop)) {
      try {
        if (el.matches(selector)) matches.unshift({ location, selector })
      } catch {}
      if (matches.length === 8) break
    }
    return matches
  }
  const paths = new WeakMap([[document.body, 'body']])
  function path(el) {
    if (!paths.has(el)) {
      const parent = el.parentElement
      const index = Array.prototype.indexOf.call(parent.children, el) + 1
      paths.set(el, path(parent) + ' > ' + el.localName + ':nth-child(' + index + ')')
    }
    return paths.get(el)
  }
  function probeColor(parent, color) {
    const probe = document.createElement('span')
    probe.style.cssText = 'position:fixed;visibility:hidden'
    probe.style.color = color
    parent.append(probe)
    const result = getComputedStyle(probe).color
    probe.remove()
    return result
  }
  const inset = (css, side) => css.backgroundClip === 'padding-box' ? parseFloat(css['border' + side + 'Width']) : 0
  const corners = ['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight']
  function radius(el, i) {
    const css = getComputedStyle(el)
    const value = css['border' + corners[i] + 'Radius']
    const size = Math.min(el.offsetWidth, el.offsetHeight)
    const r = value.endsWith('%') ? parseFloat(value) * size / 100 : parseFloat(value)
    return Math.max(0, Math.min(r, size / 2) - inset(css, i < 2 ? 'Top' : 'Bottom'))
  }
  function measure(el, item) {
    let component, role, label = el, surface = el
    let icon = el.matches('.shiba-icon-button')
    if (el.matches('.shiba-search,.shiba-input-action,.shiba-command-search,[data-shiba-field],.shiba-select')) {
      label = el.querySelector('input,textarea') || el
      component = 'Input'
      role = el.matches('.shiba-search') ? 'search' : el.matches('.shiba-command-search') ? 'command'
        : el.matches('.shiba-select') ? 'select' : label.matches('textarea') ? 'multiline' : label.type || 'text'
    } else if (el.matches('.glyph-input')) {
      component = 'Input'
      role = 'glyph'
    } else if (el.matches('button:has(> .shiba-aqua-key)')) {
      component = 'AquaKey'
      surface = el.querySelector(':scope > .shiba-aqua-key')
      label = surface.querySelector(':scope > span') || surface
      icon = surface.dataset.size === 'icon'
    } else if (el.matches('.aq-bar > button:has(.aq-tool)')) {
      component = 'LoungeTool'
      label = el.querySelector('.aq-tool')
    } else if (el.matches('.aq-list button:has(.aq-row)')) {
      component = 'ListItem'
      role = 'conversation'
      label = el.querySelector('.aq-label') || el.querySelector('.aq-row > span') || el.querySelector('.aq-row')
    } else if (el.matches('.shiba-icon-button')) {
      component = 'Button'
      role = icon ? 'icon' : 'text'
    } else if (el.matches('.aq-bubble')) {
      component = 'ChatMessage'
      label = el.querySelector('p') || el
    } else if (el.matches('[data-slot="tabs-tab"],[data-slot="segmented-control-item"]')) {
      component = el.dataset.slot
      role = el.parentElement.dataset.variant
    } else return

    const rail = el.closest('[data-slot="tabs-list"],[data-slot="segmented-control"]')
    const size = surface.dataset.fieldSize || surface.dataset.size || el.dataset.size || (rail && rail.dataset.size) || 'default'
    const variant = [role, surface.dataset.variant, role === size ? null : size].filter(Boolean).join('/')
    const rect = surface === el ? item.box : box(surface)
    const text = getComputedStyle(label)
    const metrics = {}
    if (!icon) {
      metrics.fontSize = parseFloat(text.fontSize)
      metrics.fontWeight = Number(text.fontWeight) || text.fontWeight
      metrics.lineHeight = parseFloat(text.lineHeight) || text.lineHeight
    }
    if (component === 'ListItem') {
      const secondary = surface.querySelector('.shiba-copy-reference')
      if (secondary && visible(secondary)) metrics.secondaryFontSize = parseFloat(getComputedStyle(secondary).fontSize)
    }
    if (icon) metrics.width = round(rect.width)
    const range = document.createRange()
    const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT)
    let wrapped = false
    while (walker.nextNode()) {
      if (!walker.currentNode.textContent.trim()) continue
      range.selectNodeContents(walker.currentNode)
      const lines = [...range.getClientRects()]
      if (lines.some(r => r.top >= lines[0].bottom)) wrapped = true
    }
    const actions = component === 'ListItem' ? [...surface.querySelectorAll('button')].filter(visible) : []
    const stacked = actions.some(action => box(action).top >= box(actions[0]).bottom)
    const dynamic = component === 'ChatMessage' || wrapped || stacked || (label.matches('textarea') && (label.value || label.rows > 1))
    if (!dynamic) metrics.height = round(rect.height)
    const railLabel = rail && [...label.childNodes].filter(n => n.nodeType === Node.TEXT_NODE)
      .map(n => n.textContent.trim()).join(' ').trim()
    item.sizing = {
      component, variant, metrics, box: rect, selector: surface === el ? item.selector : path(surface),
      label: railLabel || el.getAttribute('aria-label') || label.getAttribute('aria-label') || label.getAttribute('placeholder') || item.label,
      ...(dynamic && component !== 'ChatMessage' && { excluded: 'content-dependent height' }),
    }
  }
  const samples = new Map(
    Object.entries(targets).map(([name, selector]) => [document.querySelector(selector), name]),
  )
  for (const el of new Set([
    ...document.querySelectorAll('[class],[data-slot],[data-shiba-field],.shiba-select,.shiba-command-search,input[type=range]'),
    ...samples.keys(),
  ])) {
    const sample = samples.get(el)
    if (!(el instanceof HTMLElement) && !(sample && el instanceof SVGSVGElement)) continue
    const classes = [...el.classList].filter((k) => Object.hasOwn(owners, k))
    const slot = el.dataset.slot
    if (!sample && !classes.length && !slot && !el.matches('[data-shiba-field],.shiba-select,.shiba-command-search,.aq-bubble,input[type=range]')) continue
    if (slot === 'window-grip' || !visible(el)) continue
    const b = box(el)
    const css = getComputedStyle(el)
    const files = classes.flatMap(key => owners[key]).concat(slots[slot] ?? [])
    if (sample) files.push('src/components/ui/' + sample + '.tsx')
    const item = {
      sample,
      kind: classes[0] || slot || sample || 'field',
      classes,
      slot,
      owners: [...new Set(files)],
      label: el.getAttribute('aria-label') || el.getAttribute('placeholder') || (el.innerText ?? '').trim().slice(0, 55),
      selector: path(el),
      box: b,
      checks: 0,
      findings: [],
    }
    measure(el, item)
    found.push(item)
    function check(rule, actual, expected, prop, tolerance = 0.5, target = el, level = 'error') {
      item.checks++
      const numeric = typeof actual === 'number' && typeof expected === 'number'
      if (numeric ? Math.abs(actual - expected) <= tolerance : actual === expected) return
      const display = value => typeof value === 'number' ? round(value) : value
      item.findings.push({ rule, actual: display(actual), expected: display(expected), tolerance, level, sources: source(target, prop) })
    }
    if (sample) check('viewport.vertical', Math.max(0, -b.y, b.bottom - innerHeight), 0, 'height', 1)
    if (el.matches('.analog-slider input[type=range]:focus-visible')) {
      item.focus = { outline: css.outline, offset: css.outlineOffset, border: css.borderTop }
      check('slider.focus.style', css.outlineStyle, 'solid', 'outline')
      check('slider.focus.width', parseFloat(css.outlineWidth), 2, 'outline', 0)
      check('slider.focus.offset', parseFloat(css.outlineOffset), 1, 'outline-offset', 0)
      check('slider.border.width', parseFloat(css.borderTopWidth), 0, 'border', 0)
    }
    if (
      el.matches(
        '[data-shiba-field]:focus,.shiba-search:focus-within,.shiba-input-action:focus-within,.shiba-command-search:focus-within,.shiba-select:focus,.shiba-photo-overlay:focus-within',
      )
    ) {
      item.focus = {
        border: css.borderTop,
        outline: css.outline,
        offset: css.outlineOffset,
        shadow: css.boxShadow,
      }
      const focus = css.getPropertyValue('--field-focus')
      if (focus.trim()) {
        const color = probeColor(el.parentElement, focus)
        for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
          check('focus.border.' + side, css['border' + side], '1px solid ' + color, 'border')
        }
        check('focus.outline', css.outlineStyle, 'none', 'outline')
        check('focus.shadow', css.boxShadow, 'none', 'box-shadow')
        if (el !== document.activeElement && document.activeElement.matches('input,textarea')) {
          const inner = getComputedStyle(document.activeElement)
          check('focus.innerOutline', inner.outlineStyle, 'none', 'outline')
          check('focus.innerShadow', inner.boxShadow, 'none', 'box-shadow')
        }
      }
    }
    check('viewport.horizontal', Math.max(0, -b.x, b.right - innerWidth), 0, 'width', 1, el, 'review')
    if (el.matches('.shiba-icon-button,[data-slot="segmented-control-item"],.settings-nav')) {
      item.hoverable = !el.matches(':disabled,[aria-disabled="true"]')
      item.hoverKey = [item.kind, el.dataset.variant, ...classes].join('/')
      item.hoverSources = source(el, 'padding')
    }
    if (
      el.matches(
        '.desk-window-content[data-padded],.shiba-toolbar,.shiba-action-group,.settings-nav',
      )
    ) {
      const padding = side => parseFloat(css['padding' + side])
      for (const [a, b] of [['Left', 'Right'], ['Top', 'Bottom']])
        check('padding.' + a.toLowerCase(), padding(a), padding(b), 'padding', 0.25, el, 'review')
    }
    if (el.matches('.shiba-icon-button')) {
      const width = b.width - inset(css, 'Left') - inset(css, 'Right')
      const height = b.height - inset(css, 'Top') - inset(css, 'Bottom')
      check('shape.square', width, height, 'width')
    }
    if (el.matches('.shiba-icon-button,.shiba-search')) {
      const icon = el.querySelector(':scope > svg')
      if (icon && box(icon).width) {
        item.icon = box(icon)
        item.iconSources = source(icon, 'translate')
        if (el.matches('.shiba-icon-button')) check('icon.centerX', item.icon.cx, b.cx, 'translate', 0.5, icon)
        check('icon.centerY', item.icon.cy, b.cy, 'translate', 0.5, icon)
      }
    }
    if (el.matches('.shiba-icon-button,.shiba-segments,[data-slot="segmented-control-item"]')) {
      const range = document.createRange()
      for (const n of el.childNodes)
        if (n.nodeType === Node.TEXT_NODE && n.textContent.trim()) {
          range.selectNodeContents(n)
          const r = range.getBoundingClientRect()
          const overflow = Math.max(0, b.x - r.left, r.right - b.right, b.y - r.top, r.bottom - b.bottom)
          check('label.overflow', overflow, 0, 'padding')
        }
    }
    if (
      el.matches('.shiba-search,.shiba-segments,.shiba-icon-button') &&
      el.closest('.shiba-toolbar')
    ) {
      const height = css.getPropertyValue('--toolbar-control-height').trim()
      if (height.endsWith('px')) check('toolbar.height', b.height, parseFloat(height), 'height')
    }
    if (el.matches('.shiba-search,.shiba-segments,.shiba-input-action')) {
      check('border.width', parseFloat(css.borderTopWidth), 1, 'border', 0)
      const token = el.matches('.shiba-search,.shiba-input-action') ? '--field-border' : '--rim'
      if (css.getPropertyValue(token).trim() && !el.matches(':focus-within,:hover')) {
        const expected = probeColor(el, 'var(' + token + ')')
        check('border.color', css.borderTopColor, expected, 'border', 0, el, 'review')
      }
    }
    if (el.matches('.shiba-input-action,.shiba-search,.shiba-photo-overlay,.shiba-segments')) {
      for (const child of el.querySelectorAll(
        ':scope > .shiba-icon-button,:scope > [data-checked]',
      )) {
        const c = box(child),
          s = getComputedStyle(child)
        if (!c.width || !c.height) continue
        for (const [i, corner] of corners.entries()) {
          const dx = i % 2 ? b.right - c.right : c.x - b.x,
            dy = i < 2 ? c.y - b.y : b.bottom - c.bottom
          if (Math.abs(dx - dy) > 0.5 || dx < 0 || dx > 10) continue
          if (s.backgroundColor === 'rgba(0, 0, 0, 0)' && s.backgroundImage === 'none' && s.boxShadow === 'none')
            continue
          const extra = inset(s, i < 2 ? 'Top' : 'Bottom')
          const remaining = radius(el, i) - (dx + extra)
          if (remaining <= 0) continue
          const expected = child.matches('.shiba-icon-button') ? Math.min(c.width, c.height) / 2 - extra : remaining
          check('nested.radius.' + corner, radius(child, i), expected, 'radius', 0.25, child)
        }
      }
    }
    if (el.matches('.shiba-icon-button,.shiba-segments,.shiba-search')) {
      const key = [
        item.kind,
        el.dataset.variant,
        el.dataset.size,
        el.classList.contains('shiba-icon-button'),
      ].join('/')
      if (!seen.has(el.parentElement)) seen.set(el.parentElement, new Map())
      const peers = seen.get(el.parentElement),
        peer = peers.get(key)
      if (peer) {
        check('siblings.radius', radius(el, 0), radius(peer, 0), 'radius', 0.25, el, 'review')
        const p = box(peer)
        if (Math.min(p.bottom, b.bottom) > Math.max(p.y, b.y) + 1)
          check('siblings.centerY', b.cy, p.cy, 'margin', 0.5, el, 'review')
      } else peers.set(key, el)
    }
  }
  return found
}

const navigationRails = [
  ['lounge', 'LoungeTool', ['New Chat', 'Friends', 'Rooms', 'Invites']],
  ['settings', 'tabs-tab', ['Appearance', 'Account', 'About', 'System']],
]

function compareNavigation(profile, observations, { mismatches, comparisons, gaps }) {
  const component = 'MobileNavigation'
  const metrics = ['fontSize', 'lineHeight', 'fontWeight']
  for (const [state, slot, labels] of navigationRails) {
    const controls = []
    for (const label of labels) {
      const matches = observations.filter(o => o.state === state && o.component === slot && o.label === label)
      const missing = metrics.filter(key => !matches.length || matches.some(o => !Number.isFinite(o.metrics[key])))
      if (missing.length) {
        gaps.push({ profile, component, state, label, missing, required: true, reason: 'Missing navigation typography' })
      }
      controls.push(...matches)
    }
    for (const metric of metrics) {
      const samples = controls.map(({ state, label, selector, screenshot, variant, metrics, owners }) =>
        ({ state, label, selector, screenshot, variant, owners, value: metrics[metric] }))
        .filter(s => Number.isFinite(s.value))
      const result = { profile, component, variant: slot, metric, tolerance: 0, samples }
      if (new Set(samples.map(s => s.value)).size > 1) mismatches.push(result)
      else if (!gaps.some(g => g.profile === profile && g.required && g.missing.includes(metric))) comparisons.push(result)
    }
  }
}

export function compareMobileSizes(frames) {
  const mismatches = [], review = [], variants = [], gaps = [], comparisons = []
  const profiles = Map.groupBy(frames.filter(f => !f.fixture), f => f.profile)
  for (const [profile, screens] of profiles) {
    const mobile = screens.filter(f => f.mobile ?? profile === 'iphone')
    if (!mobile.length) {
      gaps.push({ profile, reason: 'No mobile app layout sampled' })
      continue
    }
    const observations = []
    for (const { state, prefix, items } of mobile) {
      const unsupported = []
      for (const { sizing, owners, kind, slot, label, selector } of items) {
        if (!sizing) {
          if (slot === 'button' || slot === 'input' || slot === 'textarea') unsupported.push({ kind, label, selector, owners })
          continue
        }
        const sample = { ...sizing, owners, state, screenshot: prefix + '.png' }
        observations.push(sample)
        if (sizing.excluded) gaps.push({ profile, state, selector: sizing.selector, reason: sizing.excluded })
      }
      if (unsupported.length) gaps.push({ profile, state, reason: 'Controls without a cross-screen sizing rule', controls: unsupported })
    }
    compareNavigation(profile, observations, { mismatches, comparisons, gaps })
    const groups = Map.groupBy(observations, o => o.component)
    for (const component of ['Input', 'AquaKey', 'ListItem', 'ChatMessage']) {
      if (!groups.has(component)) gaps.push({ profile, component, reason: 'Not observed' })
    }
    for (const [component, rows] of groups) {
      const byVariant = Map.groupBy(rows, o => o.variant)
      if (byVariant.size > 1) {
        variants.push({
          profile, component, separate: [...byVariant.keys()],
          examples: [...byVariant.values()].map(([{ state, variant, label, metrics, screenshot, selector }]) =>
            ({ state, variant, label, metrics, screenshot, selector })),
        })
      }
      function compare(variant, samples, reason) {
        const states = [...new Set(samples.map(o => o.state))]
        if (states.length < 2) {
          if (!reason) gaps.push({ profile, component, variant, states, reason: 'Only one screen' })
          return
        }
        for (const metric of new Set(samples.flatMap(o => Object.keys(o.metrics)))) {
          const unique = new Map()
          for (const { state, label, selector, screenshot, metrics, owners } of samples) {
            const value = metrics[metric]
            if (value === undefined) continue
            unique.set(JSON.stringify([state, value]), { state, label, value, selector, screenshot, owners })
          }
          const values = [...unique.values()]
          const screens = new Set(values.map(v => v.state))
          if (screens.size < 2) {
            if (!reason) gaps.push({ profile, component, variant, metric, reason: 'Less than two measurable screens' })
            continue
          }
          const numbers = values.map(v => v.value)
          const tolerance = metric === 'fontWeight' ? 0 : 0.5
          const equal = numbers.every(Number.isFinite)
            ? Math.max(...numbers) - Math.min(...numbers) <= tolerance
            : new Set(numbers).size === 1
          const result = { profile, component, variant, metric, tolerance, samples: values }
          if (equal) comparisons.push(result)
          else if (reason || screens.size !== values.length || !numbers.every(Number.isFinite))
            review.push({ ...result, reason: reason || (screens.size !== values.length ? 'Multiple values on one screen' : 'Non-numeric CSS value') })
          else mismatches.push(result)
        }
      }
      for (const [variant, samples] of byVariant) compare(variant, samples)
      if (component === 'ListItem' && byVariant.size > 1) compare('all rows', rows, 'Different list layouts')
    }
  }
  return { mismatches, review, variants, gaps, comparisons }
}
