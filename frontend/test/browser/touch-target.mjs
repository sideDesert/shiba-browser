import assert from 'node:assert/strict'

export async function checkTouchTarget(target) {
  await target.waitFor()
  const blocked = await target.evaluate(el => {
    const area = el.closest('label') ?? el
    const { width, height, x, y } = area.getBoundingClientRect()
    for (const dx of [-21, 0, 21]) for (const dy of [-21, 0, 21]) {
      const hit = document.elementFromPoint(x + width / 2 + dx, y + height / 2 + dy)
      if (!area.contains(hit)) return { dx, dy, x, y, width, height, hit: hit && (hit.getAttribute('aria-label') || hit.tagName) }
    }
    return null
  })
  assert.equal(blocked, null, target.toString() + ' ' + JSON.stringify(blocked))
}
