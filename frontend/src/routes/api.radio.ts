import { createFileRoute } from '@tanstack/react-router'
import { radioTrack } from '../application/radio/track.server'

export const Route = createFileRoute('/api/radio')({
  server: { handlers: { GET: radioTrack, HEAD: radioTrack } },
})
