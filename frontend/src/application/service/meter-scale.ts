function ticks(first: number, last: number) {
  const segments = []
  for (let i = first; i <= last; i++) {
    const radians = (i * 2.25 - 45) * Math.PI / 180
    const x = Math.sin(radians)
    const y = -Math.cos(radians)
    const length = i % 5 === 0 ? 9 : 4
    segments.push(`M${120 + x * 138} ${161 + y * 138}l${x * length} ${y * length}`)
  }
  return segments.join('')
}

export function meterScale() {
  return { scale: ticks(0, 34), redline: ticks(35, 40) }
}
