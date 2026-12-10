import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/_desktop/')({
  head: () => ({ meta: [{ title: 'Desktop · Shiba' }] }),
  component: () => null,
})
