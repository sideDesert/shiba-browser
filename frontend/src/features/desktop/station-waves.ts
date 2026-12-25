const { sin, cos, exp, PI } = Math
const cycle = PI * 2

export const waves = {
  bellweather: (x: number, t: number) =>
    (.46 + .28 * cos(cycle * 2 * x - t)) * sin(cycle * 5 * x - 3 * t),
  clementine: (x: number, t: number) =>
    .56 * sin(cycle * 2 * x - 1.6 * t) + .25 * sin(cycle * 3 * x - 2.7 * t + .6),
  april: (x: number, t: number) =>
    .78 * exp(-22 * (x - .5) ** 2) * sin(cycle * 3 * x - 2 * t)
      + .15 * sin(cycle * 6 * x - 2 * t + .8),
  western: (x: number, t: number) =>
    .75 * sin(cycle * 7 * x - 4 * t) * cos(cycle * 1.5 * x - .7 * t),
  weak: (x: number, t: number) =>
    .13 * sin(cycle * 4 * x - 2 * t + sin(5 * t)) + .09 * cos(cycle * 9 * x + 4 * t),
  clear: (x: number, t: number) => .72 * sin(cycle * 3 * x - 2 * t),
}

export type Wave = (x: number, t: number) => number
