import type { ComponentType } from 'react'

type Prototype = { title: string; Preview: ComponentType }

const entries = import.meta.glob<Prototype>('./prototypes/*.tsx', { eager: true })

export const prototypes = Object.entries(entries).map(([path, prototype]) => ({
  id: path.slice('./prototypes/'.length, -'.tsx'.length),
  title: prototype.title,
  Preview: prototype.Preview,
}))

export function findPrototype(id: string) {
  return prototypes.find(prototype => prototype.id === id)
}
