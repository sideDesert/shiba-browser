import { imageStore } from '../../images/image-store-config.server'
import { createServerFn } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'
import { readSession } from './identity.server'

export const getAuthSession = createServerFn({ method: 'GET' }).handler(async () => {
  setResponseHeader('Cache-Control', 'private, no-store')
  const session = await readSession()
  return session && { ...session, canUploadPictures: Boolean(imageStore()) }
})
