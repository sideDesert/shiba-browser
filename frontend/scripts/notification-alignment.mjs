import { roomId } from '../test/browser/social-preview.mjs'

async function panelMetrics(root) {
  const bell = await root.page().locator('.notification-trigger:visible').boundingBox()
  return root.evaluate((panel, bell) => {
    const rect = node => node.getBoundingClientRect()
    const header = panel.querySelector('header')
    const bar = document.querySelector('.desk-window[data-app="rooms"] > .desk-window-title')
    const titlebar = rect(bar)
    const context = document.createElement('canvas').getContext('2d')
    context.fillStyle = getComputedStyle(panel).backgroundColor
    context.fillRect(0, 0, 1, 1)
    return {
      opacity: context.getImageData(0, 0, 1, 1).data[3] / 255 * Number(getComputedStyle(panel).opacity),
      seam: rect(header.nextElementSibling).top - rect(header).bottom,
      searchClearance: rect(document.querySelector('.rooms-app-toolbar .shiba-search')).top - rect(panel).top,
      outerRight: innerWidth - rect(panel).right,
      bellHeight: bell.height,
      bellRight: innerWidth - bell.x - bell.width,
      bellTop: bell.y - titlebar.top,
      bellBottom: titlebar.bottom - bell.y - bell.height - parseFloat(getComputedStyle(bar).borderBottomWidth),
      overflow: Math.max(0, panel.scrollWidth - panel.clientWidth, header.scrollWidth - header.clientWidth),
    }
  }, bell)
}

export async function notifications({ page, fixture, origin, activate, capture, mobile }) {
  const items = ['Starting in five!', 'See you there'].map((preview, i) => ({
    kind: 'group', name: 'Film club', target: roomId, author: 'Mika', preview, invite: false,
    id: crypto.randomUUID(), createdAt: new Date(Date.now() - i * 60000).toISOString(),
  }))
  const panel = page.locator('.notification-panel')
  const button = name => page.getByRole('button', { name, exact: true })
  const bell = button('Notifications')
  try {
    for (const full of [false, true]) {
      let visible = full
      fixture.onNotifications = (url, method, body, json) => {
        if (method === 'POST' && body.scope === 'all') {
          visible = false
          return json({ batch: crypto.randomUUID() })
        }
        if (!visible) return json([])
        if (url.searchParams.has('panel')) return json(items)
        return json([{ ...items[0], count: 2, invites: 0, latestInvite: false }])
      }
      await page.goto(origin)
      await button('Open Film club').waitFor()
      if (full) await bell.getByText('2').waitFor()
      await activate(bell)
      await panel.getByText(full ? items[0].preview : 'You’re all caught up').waitFor()
      if (full) await panel.locator('.shiba-count-badge').and(panel.getByText('2', { exact: true })).waitFor()
      await panel.evaluate(async node => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        await Promise.all(node.getAnimations().map(a => a.finished))
      })
      await capture(full ? 'notifications-stack' : 'notifications-empty', {
        root: '.notification-panel',
        metrics: panelMetrics,
        elements: {
          header: ':scope > header', title: '[data-slot=popover-title]', close: '[aria-label="Close notifications"]',
          body: full ? '.notice-pile' : ':scope > p',
          ...(full && { clear: ':scope > header button:has-text("Clear all")', count: 'section .shiba-count-badge',
            stackClear: '[aria-label="Clear Film club"]' }),
        },
        rules: [
          ['root.overflow', 0], ['header.cy', 'close.cy', 0.5], ['title.cy', 'close.cy'],
          ['body.x', 'header.x'], ['body.right', 'header.right'],
          ...(full ? [['clear.cy', 'close.cy'], ['count.cy', 'stackClear.cy', 0.5]] : []),
          ...(mobile ? [
            ['root.searchClearance', 8], ['root.x', 12], ['root.outerRight', 12], ['root.bellRight', 12],
            ['root.bellHeight', 44], ['root.bellTop', 6], ['root.bellBottom', 6], ['root.seam', 0], ['root.opacity', 1, 0.001],
            ...(full ? [['stackClear.rightInset', 5], ['clear.height', 44]] : []),
            ['title.leftInset', 11], ['close.rightInset', 5], ['close.height', 44], ['close.width', 44],
          ] : [['root.width', 390], ['root.seam', 12], ['root.opacity', 0]]),
        ],
      })
      if (full) {
        await activate(button('Clear all'))
        await panel.getByText('You’re all caught up').waitFor()
        await button('Undo').waitFor()
      }
      await activate(button('Close notifications'))
      await panel.waitFor({ state: 'hidden' })
    }
  } finally {
    delete fixture.onNotifications
  }
}
