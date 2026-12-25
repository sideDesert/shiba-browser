import { createFileRoute } from '@tanstack/react-router'
import { uploadImage } from '../features/images/picture-store.server'

export const Route = createFileRoute('/api/pictures')({
  server: { handlers: { POST: ({ request }) => uploadImage(request, 'picture') } },
})
