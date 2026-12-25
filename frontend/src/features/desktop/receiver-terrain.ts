import { matrixDot } from '../../components/ui/matrix-path'

export function coastline(width: number, height: number) {
  const field = new Uint8Array(width * height)
  let seed = 1978
  const random = Float32Array.from({ length: 65536 }, () => {
    seed = seed * 16807 % 2147483647
    return seed / 1073741824 - 1
  })
  function noise(x: number, y: number) {
    const i = Math.floor(x)
    const j = Math.floor(y)
    const index = i + j * 256
    const u = x - i
    const v = y - j
    const a = u * u * (3 - 2 * u)
    const b = v * v * (3 - 2 * v)
    return (1 - b) * ((1 - a) * random[index] + a * random[index + 1])
      + b * ((1 - a) * random[index + 256] + a * random[index + 257])
  }

  for (let i = 0; i < field.length; i++) {
    const x = (i % width) / width
    const y = Math.floor(i / width) / height
    const hill = (cx: number, cy: number, rx: number, ry: number) =>
      Math.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2))
    let elevation = .54 - x * .45 - y * .34
      + .55 * hill(.67, .21, .16, .21) + .23 * hill(.38, .36, .16, .27)
      - .44 * hill(.54, .74, .17, .18) + .22 * hill(.74, .53, .08, .19)
      + .2 * hill(.88, .81, .07, .12)
    for (let frequency = 7; frequency <= 56; frequency *= 2)
      elevation += noise(x * frequency, y * frequency * .6) * 1.35 / frequency
    field[i] = Number(elevation > 0)
  }

  let shore = ''
  let land = ''
  for (let i = 0; i < field.length; i++) {
    if (!field[i]) continue
    const x = i % width
    const y = Math.floor(i / width)
    if ((x > 0 && !field[i - 1]) || (x < width - 1 && !field[i + 1])
      || (y > 0 && !field[i - width]) || (y < height - 1 && !field[i + width]))
      shore += matrixDot(x, y)
    else if ((x + y) % 2 === 0) land += matrixDot(x, y)
  }
  return { land, shore }
}
