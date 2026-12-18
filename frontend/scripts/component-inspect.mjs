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
  function source(el, prop) {
    return styles
      .filter((s) => {
        if (!s.properties.some((p) => p.includes(prop) || prop.includes(p))) return false
        try {
          return el.matches(s.selector)
        } catch {
          return false
        }
      })
      .slice(-8)
      .map(({ location, selector }) => ({ location, selector }))
  }
  function path(el) {
    const parts = []
    while (el && el !== document.body) {
      const id = Array.from(el.parentElement.children).indexOf(el) + 1
      parts.unshift(el.localName + ':nth-child(' + id + ')')
      el = el.parentElement
    }
    return 'body > ' + parts.join(' > ')
  }
  const corners = ['TopLeft', 'TopRight', 'BottomLeft', 'BottomRight']
  const radius = (el, i) => {
    const css = getComputedStyle(el),
      v = css['border' + corners[i] + 'Radius']
    const r = v.endsWith('%') ? (parseFloat(v) * Math.min(el.offsetWidth, el.offsetHeight)) / 100 : parseFloat(v)
    return Math.max(
      0,
      Math.min(r, Math.min(el.offsetWidth, el.offsetHeight) / 2) -
        (css.backgroundClip === 'padding-box'
          ? parseFloat(css[i < 2 ? 'borderTopWidth' : 'borderBottomWidth'])
          : 0),
    )
  }
  function measure(el, item) {
    let component, role, label = el, surface = el
    const icon = el.matches('.shiba-icon-button')
    if (el.matches('.shiba-search,.shiba-input-action,.shiba-command-search,[data-shiba-field],.shiba-select')) {
      label = el.querySelector('input,textarea') || el
      component = 'Input'
      role = el.matches('.shiba-search') ? 'search' : el.matches('.shiba-command-search') ? 'command'
        : el.matches('.shiba-select') ? 'select' : label.matches('textarea') ? 'multiline' : label.type || 'text'
    } else if (el.matches('.shiba-person-name')) {
      component = 'ListItem'
      surface = el.closest('li') || el.parentElement
      role = 'person'
    } else if (el.matches('.chat-inbox-entry')) {
      component = 'ListItem'
      role = 'conversation'
      label = el.querySelector('.conversation-summary > span') || el
    } else if (el.matches('.shiba-button:not(.friend-message)')) {
      component = 'Button'
      role = icon ? 'icon' : 'text'
    } else if (el.matches('.shiba-avatar')) {
      component = 'Avatar'
      role = el.hasAttribute('data-group') ? 'group' : 'individual'
      label = el.querySelector('[data-slot="avatar-fallback"]') || el
    } else if (el.matches('.shiba-chat-message')) {
      component = 'ChatMessage'
      label = el.querySelector('p') || el
    } else if (el.matches('[data-slot="tabs-tab"],[data-slot="segmented-control-item"]')) {
      component = el.dataset.slot
      role = el.parentElement.dataset.variant
    } else return

    const rail = el.closest('[data-slot="tabs-list"],[data-slot="segmented-control"]')
    const size = surface.dataset.size || el.dataset.size || (rail && rail.dataset.size) || 'default'
    const variant = [role, surface.dataset.variant, role === size ? null : size].filter(Boolean).join('/')
    const rect = box(surface)
    const text = getComputedStyle(label)
    const metrics = {}
    if (!icon) {
      metrics.fontSize = parseFloat(text.fontSize)
      metrics.fontWeight = Number(text.fontWeight) || text.fontWeight
      metrics.lineHeight = parseFloat(text.lineHeight) || text.lineHeight
    }
    if (component === 'ListItem') {
      const secondary = surface.querySelector('.conversation-summary small, .shiba-person-name small, .shiba-copy-reference')
      if (secondary && visible(secondary)) metrics.secondaryFontSize = parseFloat(getComputedStyle(secondary).fontSize)
    }
    if (icon || component === 'Avatar') metrics.width = round(rect.width)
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
    const dynamic = wrapped || stacked || (label.matches('textarea') && (label.value || label.rows > 1))
    if (!dynamic) metrics.height = round(rect.height)
    const railLabel = rail && [...label.childNodes].filter(n => n.nodeType === Node.TEXT_NODE)
      .map(n => n.textContent.trim()).join(' ').trim()
    item.sizing = {
      component, variant, metrics, box: rect, selector: path(surface),
      label: railLabel || label.getAttribute('aria-label') || label.getAttribute('placeholder') || item.label,
      ...(dynamic && { excluded: 'content-dependent height' }),
    }
  }
  const samples = new Map(
    Object.entries(targets).map(([name, selector]) => [document.querySelector(selector), name]),
  )
  for (const el of new Set([
    ...document.querySelectorAll('[class],[data-slot],[data-shiba-field],.shiba-select,.shiba-command-search'),
    ...samples.keys(),
  ])) {
    const sample = samples.get(el)
    if (!(el instanceof HTMLElement)) continue
    const classes = [...el.classList].filter((k) => Object.hasOwn(owners, k))
    const slot = el.dataset.slot
    if (
      !sample &&
      !classes.length &&
      !slot &&
      !el.matches('[data-shiba-field],.shiba-select,.shiba-command-search')
    )
      continue
    if (slot === 'window-grip') continue
    if (!visible(el)) continue
    const b = box(el),
      css = getComputedStyle(el)
    const item = {
      sample,
      kind: classes[0] || slot || sample || 'field',
      classes,
      slot,
      owners: [
        ...new Set(
          classes
            .flatMap((k) => owners[k])
            .concat(slots[slot] ?? [], sample ? ['src/components/ui/' + sample + '.tsx'] : []),
        ),
      ],
      label:
        el.getAttribute('aria-label') ||
        el.getAttribute('placeholder') ||
        (el.innerText ?? '').trim().slice(0, 55),
      selector: path(el),
      box: b,
      checks: 0,
      findings: [],
    }
    measure(el, item)
    found.push(item)
    function check(rule, actual, expected, prop, tolerance = 0.5, target = el, level = 'error') {
      item.checks++
      if (
        typeof actual === 'number' && typeof expected === 'number'
          ? Math.abs(actual - expected) <= tolerance
          : actual === expected
      )
        return
      item.findings.push({
        rule,
        actual: typeof actual === 'number' ? round(actual) : actual,
        expected: typeof expected === 'number' ? round(expected) : expected,
        tolerance,
        level,
        sources: source(target, prop),
      })
    }
    if (sample) check('viewport.vertical', Math.max(0, -b.y, b.bottom - innerHeight), 0, 'height', 1)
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
      if (css.getPropertyValue('--field-focus').trim()) {
        const probe = document.createElement('span')
        probe.style.cssText = 'position:fixed;visibility:hidden;color:var(--field-focus)'
        probe.style.color = css.getPropertyValue('--field-focus')
        el.parentElement.append(probe)
        const color = getComputedStyle(probe).color
        probe.remove()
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
    if (el.matches('.shiba-button,.shiba-image-choice,[data-slot="segmented-control-item"],.settings-nav')) {
      item.hoverable = !el.matches(':disabled,[aria-disabled="true"]')
      item.hoverKey = [item.kind, el.dataset.variant, ...classes].join('/')
      item.hoverSources = source(el, 'padding')
    }
    if (
      el.matches(
        '.desk-window-content[data-padded],.shiba-toolbar,.shiba-action-group,.shiba-button:not(.shiba-icon-button),.settings-nav',
      )
    ) {
      for (const [a, b] of [
        ['Left', 'Right'],
        ['Top', 'Bottom'],
      ]) {
        check(
          'padding.' + a.toLowerCase(),
          parseFloat(css['padding' + a]),
          parseFloat(css['padding' + b]),
          'padding',
          0.25,
          el,
          'review',
        )
      }
    }
    if (el.matches('.shiba-icon-button,.shiba-avatar')) {
      const inset = side => css.backgroundClip === 'padding-box' ? parseFloat(css['border' + side + 'Width']) : 0
      check('shape.square', b.width - inset('Left') - inset('Right'), b.height - inset('Top') - inset('Bottom'), 'width')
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
    if (el.matches('.shiba-button,.shiba-segments,[data-slot="segmented-control-item"],.shiba-image-choice')) {
      const range = document.createRange()
      for (const n of el.childNodes)
        if (n.nodeType === Node.TEXT_NODE && n.textContent.trim()) {
          range.selectNodeContents(n)
          const r = range.getBoundingClientRect()
          check(
            'label.overflow',
            Math.max(0, b.x - r.left, r.right - b.right, b.y - r.top, r.bottom - b.bottom),
            0,
            'padding',
            0.5,
          )
        }
    }
    if (
      el.matches('.shiba-search,.shiba-segments,.shiba-button:not(.shiba-search *)') &&
      el.closest('.shiba-toolbar')
    ) {
      const height = css.getPropertyValue('--toolbar-control-height').trim()
      if (height.endsWith('px')) check('toolbar.height', b.height, parseFloat(height), 'height')
    }
    if (el.matches('.shiba-search,.shiba-segments,.shiba-input-action,.shiba-button[data-variant="secondary"]')) {
      check('border.width', parseFloat(css.borderTopWidth), 1, 'border', 0)
      const token = el.matches('.shiba-search,.shiba-input-action') ? '--field-border' : '--rim'
      if (css.getPropertyValue(token).trim() && !el.matches(':focus-within,:hover')) {
        const probe = document.createElement('span')
        probe.style.cssText = 'position:fixed;visibility:hidden;color:var(' + token + ')'
        el.append(probe)
        const expected = getComputedStyle(probe).color
        probe.remove()
        check('border.color', css.borderTopColor, expected, 'border', 0, el, 'review')
      }
    }
    if (el.matches('.shiba-input-action,.shiba-image-choice,.shiba-search,.shiba-segments')) {
      for (const child of el.querySelectorAll(
        ':scope > .shiba-icon-button,:scope > [data-checked],:scope.shiba-image-choice > span:first-child',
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
          const extra =
            s.backgroundClip === 'padding-box' ? parseFloat(i < 2 ? s.borderTopWidth : s.borderBottomWidth) : 0
          const inset = dx + extra
          if (inset >= radius(el, i)) continue
          const expected = child.matches('.shiba-icon-button') ? Math.min(c.width, c.height) / 2 - extra : radius(el, i) - inset
          check('nested.radius.' + corner, radius(child, i), expected, 'radius', 0.25, child)
        }
      }
    }
    if (el.matches('.shiba-button,.shiba-image-choice,.shiba-segments,.shiba-search')) {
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
  ['chat', 'segmented-control-item', ['All', 'Direct', 'Groups']],
  ['friends', 'tabs-tab', ['Friends', 'Requests']],
  ['settings', 'tabs-tab', ['Appearance', 'Wallpaper', 'Sounds', 'Account']],
]

function compareNavigation(profile, observations, { mismatches, comparisons, gaps }) {
  const component = 'MobileNavigation'
  const metrics = ['fontSize', 'lineHeight', 'fontWeight']
  const controls = []
  for (const [state, slot, labels] of navigationRails) {
    for (const label of labels) {
      const matches = observations.filter(o => o.state === state && o.component === slot && o.label === label)
      const missing = metrics.filter(key => !matches.length || matches.some(o => !Number.isFinite(o.metrics[key])))
      if (missing.length) {
        gaps.push({ profile, component, state, label, missing, required: true, reason: 'Missing navigation typography' })
      }
      controls.push(...matches)
    }
  }
  for (const metric of metrics) {
    const samples = controls.map(({ state, label, selector, screenshot, variant, metrics, owners }) =>
      ({ state, label, selector, screenshot, variant, owners, value: metrics[metric] }))
      .filter(s => Number.isFinite(s.value))
    const result = { profile, component, variant: 'navigation', metric, tolerance: 0, samples }
    if (new Set(samples.map(s => s.value)).size > 1) mismatches.push(result)
    else if (!gaps.some(g => g.profile === profile && g.required && g.missing.includes(metric))) comparisons.push(result)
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
      const unsupported = new Set()
      for (const { sizing, owners, kind, slot } of items) {
        if (!sizing) {
          if (slot === 'button' || slot === 'input' || slot === 'textarea') unsupported.add(kind)
          continue
        }
        const sample = { ...sizing, owners, state, screenshot: prefix + '.png' }
        observations.push(sample)
        if (sizing.excluded) gaps.push({ profile, state, selector: sizing.selector, reason: sizing.excluded })
      }
      if (unsupported.size) gaps.push({ profile, state, reason: 'Unclassified or embedded controls', kinds: [...unsupported] })
    }
    compareNavigation(profile, observations, { mismatches, comparisons, gaps })
    const groups = Map.groupBy(observations, o => o.component)
    for (const component of ['Input', 'Button', 'ListItem', 'ChatMessage']) {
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
