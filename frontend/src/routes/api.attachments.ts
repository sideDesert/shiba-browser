import { createFileRoute } from '@tanstack/react-router'
import { attachment, uploadImage } from '../features/images/picture-store.server'

export const Route = createFileRoute('/api/attachments')({
  server: { handlers: { GET: attachment, POST: ({ request }) => uploadImage(request, 'attachment') } },
})
