import catalog from './catalog.json'

export const stations = catalog
export const allStations = stations.map((_, i) => i)
export const wrap = (n: number, size = stations.length) => ((n % size) + size) % size
export const distance = (n: number, size = stations.length) => wrap(n + size / 2, size) - size / 2
