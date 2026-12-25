import { createFileRoute } from '@tanstack/react-router'
import { Welcome } from '../features/welcome/welcome'

export const Route = createFileRoute('/welcome')({
  head: () => ({ meta: [
    { title: 'Shiba · Watch parties for couples and friends' },
    { name: 'description', content: 'Host a watch party from your phone or iPad. Control one cloud browser and watch together on a video call with your partner or 15+ friends.' },
  ] }),
  component: Welcome,
})
