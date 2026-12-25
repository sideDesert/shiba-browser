import type { QueryClient } from '@tanstack/react-query'

export abstract class Session<State extends object> {
  private readonly listeners = new Set<() => void>()
  constructor(protected readonly client: QueryClient, protected state: State) {}

  getSnapshot = () => this.state
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  protected mutate<T>(mutationFn: () => Promise<T>) {
    const { client } = this
    return client.getMutationCache().build(client, client.defaultMutationOptions({ mutationFn })).execute(undefined)
  }

  protected abstract transition(next: State): void | false

  protected update(changes: Partial<State>) {
    const next = { ...this.state, ...changes }
    if (this.transition(next) === false) return
    if ((Object.keys(next) as (keyof State)[]).every(key => this.state[key] === next[key])) return
    this.state = next
    for (const listener of this.listeners) listener()
  }
}
