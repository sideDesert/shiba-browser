import { createFileRoute } from '@tanstack/react-router'
import { isSameOrigin, readSession } from '../features/auth/server/identity.server'
import { storePicture, PictureError } from '../features/images/picture-store.server'

function json(value: unknown, status: number) {
  return Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

export const Route = createFileRoute('/api/pictures')({
  server: { handlers: { POST: async ({ request }) => {
    if (!isSameOrigin(request)) return json({ message: 'A same-origin request is required.' }, 403)
    try {
      if (!await readSession()) return json({ message: 'Sign in to upload a picture.' }, 401)
      return json({ url: await storePicture(request) }, 201)
    } catch (error) {
      if (error instanceof PictureError) return json({ message: error.message }, error.status)
      return json({ message: 'Picture upload is unavailable. Try again later.' }, 503)
    }
  } } },
})
