import { useSyncExternalStore } from 'react'

type Options = {
  id?: string
  duration?: number
  description?: string
  symbol?: number[]
  action?: { label: string; onAction: () => void }
}

export type ToastItem = Options & {
  key: number
  title: string
  duration: number
  type: 'info' | 'success' | 'error'
}

const empty: ToastItem[] = []
let queue = empty
let sequence = 0
const listeners = new Set<() => void>()

function publish(items: ToastItem[]) {
  queue = items
  listeners.forEach(listener => listener())
}

function enqueue(type: ToastItem['type']) {
  return (title: string, options: Options = {}) => {
    const item = { duration: 6000, ...options, type, title, key: ++sequence }
    const index = options.id ? queue.findIndex(entry => entry.id === options.id) : -1
    publish(index < 0 ? [...queue, item] : queue.map((entry, i) => i === index ? item : entry))
  }
}

export const toast = {
  info: enqueue('info'),
  error: enqueue('error'),
  success: enqueue('success'),
  clear() { publish(empty) },
  dismiss(id: string | number) {
    const next = queue.filter(item => item.key !== id && item.id !== id)
    if (next.length !== queue.length) publish(next)
  },
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useToastQueue() {
  return useSyncExternalStore(subscribe, () => queue, () => empty)
}
