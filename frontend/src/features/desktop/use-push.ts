import { useMutation, useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { toast } from '../../components/ui/toast'
import { api } from '../../lib/api'

const path = '/api/notifications?push=1'
const settings = z.object({ publicKey: z.string(), endpoint: z.string() })

export async function clearBrowserAlerts() {
  const worker = navigator.serviceWorker
  if (!worker) return
  const registration = await worker.getRegistration()
  if (!registration || !registration.pushManager) return
  const subscription = await registration.pushManager.getSubscription()
  if (subscription) await subscription.unsubscribe()
  for (const notification of await registration.getNotifications()) notification.close()
}

export function usePush() {
  const state = useQuery({
    queryKey: ['web-push'],
    enabled: typeof window !== 'undefined' && window.isSecureContext &&
      'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
    retry: false,
    queryFn: async () => {
      const { publicKey, endpoint } = await api.get(path, settings)
      if (!publicKey) return null
      if (!import.meta.env.PROD) await navigator.serviceWorker.register('/sw.js')
      const registration = await navigator.serviceWorker.ready
      const manager = registration.pushManager
      const subscription = await manager.getSubscription()
      return { manager, publicKey, enabled: subscription !== null && subscription.endpoint === endpoint && Notification.permission === 'granted' }
    },
  })
  const change = useMutation({
    mutationFn: async () => {
      if (!state.data) return
      const { manager, publicKey, enabled } = state.data
      if (!enabled && await Notification.requestPermission() !== 'granted') {
        toast.error('Allow notifications in your browser settings to enable alerts.')
        return
      }
      if (enabled) {
        await api.post(path, { action: 'disable' }, z.void())
        await clearBrowserAlerts()
        return
      }
      const previous = await manager.getSubscription()
      if (previous) await previous.unsubscribe()
      const applicationServerKey = Uint8Array.from(atob(publicKey.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))
      const sub = await manager.subscribe({ userVisibleOnly: true, applicationServerKey })
      const { keys } = sub.toJSON()
      try {
        await api.post(path, { endpoint: sub.endpoint, keys: keys ?? {} }, z.void())
      } catch (error) {
        await sub.unsubscribe()
        throw error
      }
    },
    onError: () => toast.error('Couldn’t update browser alerts. Try again.'),
    onSettled: async () => { await state.refetch() },
  })
  return state.data && { enabled: state.data.enabled, busy: change.isPending, toggle: () => change.mutate() }
}
