import { authorizedBackend, isSameOrigin, readSession } from '../auth/server/identity.server'
import { privateHeaders, RequestFailure } from '../../lib/private-response.server'
import { imageStore } from './image-store-config.server'
import { createHash } from 'node:crypto'
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import sharp from 'sharp'
import { pictureSizeLimit, pictureTypes } from '../../shared/picture'

const tooLarge = () => new RequestFailure(413, 'Choose a picture of 5 MiB or less.')

async function readPicture(request: Request) {
  if (Number(request.headers.get('content-length')) > pictureSizeLimit) throw tooLarge()
  if (!request.body) throw new RequestFailure(400, 'Choose a picture first.')
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of request.body) {
    size += chunk.byteLength
    if (size > pictureSizeLimit) throw tooLarge()
    if (chunk.byteLength) chunks.push(chunk)
  }
  return Buffer.concat(chunks, size)
}

function fileType(bytes: Buffer) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png'
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  return undefined
}

async function normalize(bytes: Buffer) {
  try {
    const photo = sharp(bytes, { limitInputPixels: 20_000_000, failOn: 'warning' })
    const info = await photo.metadata()
    if (!info.width || !info.height || info.width > 8192 || info.height > 8192 || (info.pages ?? 1) > 1) {
      throw new Error('Invalid dimensions or animation')
    }
    return await photo.rotate().resize(512, 512, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 78 }).toBuffer()
  } catch {
    throw new RequestFailure(422, 'Choose a still picture up to 20 megapixels and 8192 pixels per side.')
  }
}

async function normalizedPicture(request: Request) {
  const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
  if (!type || !pictureTypes.includes(type)) throw new RequestFailure(415, 'Choose a JPEG, PNG, or WebP picture.')
  const bytes = await readPicture(request)
  if (fileType(bytes) !== type) throw new RequestFailure(415, 'The file contents do not match its image type.')
  return normalize(bytes)
}

async function storePicture(request: Request) {
  const config = imageStore()
  if (!config) throw new RequestFailure(503, 'Picture storage is not configured yet.')
  const webp = await normalizedPicture(request)
  const key = 'pictures/' + createHash('sha256').update(webp).digest('hex') + '.webp'
  const client = new S3Client({ region: config.region, endpoint: config.endpoint, credentials: config.credentials, forcePathStyle: true })
  try {
    await client.send(new PutObjectCommand({
      Bucket: config.bucket, Key: key, Body: webp, ContentType: 'image/webp',
      CacheControl: 'public,max-age=31536000,immutable',
      ACL: process.env.SHIBA_IMAGE_ACL === 'public-read' ? 'public-read' : undefined,
    }), { abortSignal: AbortSignal.timeout(15_000) })
  } finally {
    client.destroy()
  }
  return config.base + '/' + key
}

const attachmentHeaders = { ...privateHeaders, 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff' }
const attachmentPath = (request: Request) => '/api/attachments' + new URL(request.url).search

export async function attachment({ request }: { request: Request }) {
  const { response } = await authorizedBackend(attachmentPath(request))
  if (!response.ok) return Response.json({ message: 'Image unavailable.' }, { status: response.status, headers: attachmentHeaders })
  return new Response(response.body, { headers: { ...attachmentHeaders, 'Content-Type': 'image/webp' } })
}

export async function uploadImage(request: Request, target: 'attachment' | 'picture') {
  const chat = target === 'attachment'
  const headers = chat ? attachmentHeaders : privateHeaders
  const fail = (status: number, message: string) => Response.json({ message }, { status, headers })
  if (!isSameOrigin(request)) return fail(403, 'A same-origin request is required.')
  try {
    if (!await readSession()) return fail(401, chat ? 'Sign in to attach an image.' : 'Sign in to upload a picture.')
    if (!chat) return Response.json({ url: await storePicture(request) }, { headers, status: 201 })
    const { response } = await authorizedBackend(attachmentPath(request), {
      method: 'POST', headers: { 'Content-Type': 'image/webp' }, body: new Uint8Array(await normalizedPicture(request)),
    })
    if (!response.ok) return fail(response.status, 'Could not attach an image to this chat.')
    return Response.json(await response.json(), { headers, status: 201 })
  } catch (error) {
    if (error instanceof RequestFailure) return fail(error.status, error.message)
    return fail(503, chat ? 'Image upload unavailable.' : 'Picture upload is unavailable. Try again later.')
  }
}
