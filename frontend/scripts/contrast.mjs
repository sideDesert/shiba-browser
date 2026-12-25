import sharp from 'sharp'

const linear = Array.from({ length: 256 }, (_, i) => {
  const v = i / 255
  return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4
})
function luminance(rgb, i = 0) {
  return .2126 * linear[rgb[i]] + .7152 * linear[rgb[i + 1]] + .0722 * linear[rgb[i + 2]]
}
function ratio(a, b) {
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
}
async function pixels(locator, style = '') {
  const png = await locator.screenshot({ style, animations: 'disabled', caret: 'hide' })
  return sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true })
}
function coverage(a, b, minimum) {
  if (a.info.width !== b.info.width || a.info.height !== b.info.height) throw Error('State changed dimensions')
  let count = 0
  for (let i = 0; i < a.data.length; i += 3) {
    if (ratio(luminance(a.data, i), luminance(b.data, i)) >= minimum) count++
  }
  return count / (a.info.width * a.info.height)
}
function background({ info, data }) {
  const samples = []
  for (let y = 2; y < info.height - 2; y++) {
    for (let x = 2; x < info.width - 2; x++) samples.push(luminance(data, (y * info.width + x) * 3))
  }
  return samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)]
}
async function foreground(locator, property = 'color') {
  return luminance(await locator.evaluate((node, prop) => {
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.fillStyle = getComputedStyle(node)[prop]
    ctx.fillRect(0, 0, 1, 1)
    return [...ctx.getImageData(0, 0, 1, 1).data]
  }, property))
}

export { ratio, pixels, coverage, background, foreground }
