import { z } from 'zod'
import { api } from '../../lib/api'
import { contacts, person, type friendAction } from './friends-schema'

export const friendsApi = {
  list: (signal: AbortSignal) => api.get('/api/friends', contacts, { signal }),
  search: (query: string, signal: AbortSignal) => api.get('/api/friends?' + new URLSearchParams({ q: query }), z.array(person), { signal }),
  act: (action: z.infer<typeof friendAction>['action'], id: string) => api.post('/api/friends', { action, id }, z.void()),
}
