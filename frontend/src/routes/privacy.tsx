import { createFileRoute } from '@tanstack/react-router'
import { Privacy } from '../features/welcome/privacy'

export const Route = createFileRoute('/privacy')({
  head: () => ({ meta: [{ title: 'Privacy · Shiba' }] }),
  component: Privacy,
})
