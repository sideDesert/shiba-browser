export function matrixDot(x: number, y: number) {
  return 'M' + (x + .5) + ' ' + (y + .5) + 'h0'
}

export function matrixPath(cells: number[], height = 7) {
  let path = ''
  for (const [x, column] of cells.entries())
    for (let y = 0; y < height; y++)
      if (column & (1 << y)) path += matrixDot(x, y)
  return path
}
