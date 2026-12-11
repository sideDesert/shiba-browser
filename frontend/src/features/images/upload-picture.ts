import { z } from 'zod'
import { pictureError } from '../../shared/picture'

export async function uploadPicture(file: File): Promise<string> {
  const error = pictureError(file)
  if (error) throw new Error(error)
  const response = await fetch('/api/pictures', { method: 'POST', headers: { 'Content-Type': file.type }, body: file })
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new Error(body && typeof body.message === 'string' ? body.message : 'Couldn’t upload the picture.')
  return z.object({ url: z.url().refine(url => new URL(url).protocol === 'https:') }).parse(body).url
}
