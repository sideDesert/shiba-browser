import catalog from './catalog.json'

export const stations = catalog
export const degreesPerStation = 360 / stations.length
export const wrap = (n: number) => ((n % stations.length) + stations.length) % stations.length
const half = stations.length / 2
export const distance = (n: number) => wrap(n + half) - half
