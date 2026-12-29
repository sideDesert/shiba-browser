import { clearBrowserAlerts } from '../features/desktop/use-push'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouteContext } from '@tanstack/react-router'
import { z } from 'zod'
import { api } from '../lib/api'
import { uploadPicture } from '../features/images/upload-picture'
import { profileSchema } from '../features/desktop/profile'
import { endpoint, refreshNotices } from '../features/desktop/notice-feed'
import { toast } from '../components/ui/toast'
import { Console, type LoungeProps } from './service/service'

export { Console }
const accountSchema = profileSchema.extend({ email: z.string().optional() })
const profileKey = ['profile']

export async function clearAlertsBeforeExit() {
  let timer: number | undefined
  const timeout = new Promise<void>(resolve => { timer = window.setTimeout(resolve, 1500) })
  try {
    await Promise.race([clearBrowserAlerts(), timeout]).catch(() => undefined)
  } finally {
    window.clearTimeout(timer)
  }
}

export function ApplicationShell(props: Omit<LoungeProps, 'noticeActions'>) {
  const client = useQueryClient()
  const { userId, canUploadPictures: canUpload } = useRouteContext({ from: '/_desktop', select: context => context.session! })
  const handbook = useRouteContext({ from: '/_desktop', select: context => context.handbook })
  const [requested, request] = useState(false)
  const profile = useQuery({
    queryKey: profileKey,
    queryFn: ({ signal }) => api.get('/api/profile', accountSchema, { signal }),
    enabled: requested, refetchOnReconnect: true,
  })
  return <div data-lounge-theme="dark" style={{ display: 'contents' }}>
    <Console {...props} initialApp={handbook ? 'Handbook' : undefined} initiallyPowered account={{
      setActive: request,
      canUpload,
      profile: profile.data ? { phase: 'ready', ...profile.data }
        : profile.isError ? { phase: 'failed', retry: () => { void profile.refetch() } }
        : { phase: 'loading' },
      async logout() {
        if (props.onCloseLounge) props.onCloseLounge()
        await clearAlertsBeforeExit()
      },
      browserStatus: signal => api.get('/api/profile?target=browser', z.object({ is_active: z.boolean() }), { signal }),
      async deleteData(target) {
        await api.delete('/api/profile?target=' + target, z.void())
        if (target === 'account') {
          await clearAlertsBeforeExit()
          window.location.replace('/login')
        }
      },
      async save({ name, portrait }) {
        const displayName = profileSchema.shape.displayName.safeParse(name)
        if (!displayName.success) throw new Error('Invalid display name')
        const avatarUrl = portrait instanceof File ? await uploadPicture(portrait) : portrait ?? ''
        const saved = await api.patch('/api/profile', { displayName: displayName.data, avatarUrl }, accountSchema)
        await client.cancelQueries({ queryKey: profileKey, exact: true })
        client.setQueryData(profileKey, saved)
      },
    }} noticeActions={{
      async dismiss({ id, kind }) {
        const { batch } = await api.post(endpoint, { action: 'dismiss', scope: 'item', kind, id }, z.object({ batch: z.uuid() }))
        toast.dismiss('notice-' + id)
        void refreshNotices(client, userId)
        return batch
      },
      async undo(id) {
        await api.post(endpoint, { action: 'undo', id }, z.void())
        void refreshNotices(client, userId)
      },
    }} />
  </div>
}
