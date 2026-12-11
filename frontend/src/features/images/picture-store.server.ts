import { imageStore } from './image-store-config.server'
import { createHash } from 'node:crypto'
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import sharp from 'sharp'
import { pictureSizeLimit, pictureTypes } from '../../shared/picture'

export class PictureError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

const tooLarge = () => new PictureError(413, 'Choose a picture of 5 MiB or less.')

async function readPicture(request: Request) {
  if (Number(request.headers.get('content-length')) > pictureSizeLimit) throw tooLarge()
  if (!request.body) throw new PictureError(400, 'Choose a picture first.')
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > pictureSizeLimit) {
        await reader.cancel()
        throw tooLarge()
      }
      if (value.byteLength) chunks.push(value)
    }
    return Buffer.concat(chunks, size)
  } finally {
    reader.releaseLock()
  }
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
    throw new PictureError(422, 'Choose a still picture up to 20 megapixels and 8192 pixels per side.')
  }
}

export async function storePicture(request: Request) {
  const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
  if (!type || !pictureTypes.includes(type)) throw new PictureError(415, 'Choose a JPEG, PNG, or WebP picture.')
  const config = imageStore()
  if (!config) throw new PictureError(503, 'Picture storage is not configured yet.')
  const bytes = await readPicture(request)
  if (fileType(bytes) !== type) throw new PictureError(415, 'The file contents do not match its image type.')
  const webp = await normalize(bytes)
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
