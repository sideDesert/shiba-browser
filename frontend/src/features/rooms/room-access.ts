import { z } from 'zod'
import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import { roomForMember } from './live-api.server'

export const getRoomForMember = createServerFn({ method: 'GET' })
  .validator(z.string())
  .handler(({ data }) => {
    setResponseHeader('Cache-Control', 'private, no-store')
    return roomForMember(data)
  })
