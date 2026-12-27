import { GetObjectCommand, HeadObjectCommand, S3Client, S3ServiceException } from '@aws-sdk/client-s3'
import { readSession } from '../../features/auth/server/identity.server'
import { privateHeaders } from '../../lib/private-response.server'
import catalog from './catalog.json'

const files = new Set(catalog.flatMap(station => station.songs.map(song => song.file)))
let storage: S3Client | undefined

function storageClient() {
  const { SHIBA_RADIO_ACCOUNT: account, SHIBA_RADIO_ACCESS_KEY: accessKeyId, SHIBA_RADIO_SECRET_KEY: secretAccessKey } = process.env
  if (!account || !accessKeyId || !secretAccessKey) return
  storage ??= new S3Client({
    region: 'auto', endpoint: 'https://' + account + '.r2.cloudflarestorage.com',
    credentials: { accessKeyId, secretAccessKey }, forcePathStyle: true,
  })
  return storage
}

const failure = (status: number) => new Response(null, { status, headers: privateHeaders })

export async function radioTrack({ request }: { request: Request }) {
  const file = new URL(request.url).searchParams.get('file')
  if (!file || !files.has(file)) return failure(404)
  if (request.headers.get('sec-fetch-site') === 'cross-site') return failure(403)
  try {
    if (!await readSession()) return failure(401)
    const client = storageClient()
    if (!client) return failure(503)
    const range = request.headers.get('range')
    if (range && (!range.startsWith('bytes=') || range.includes(','))) return failure(416)
    const input = { Bucket: 'shiba', Key: 'radio/' + file }
    const options = { abortSignal: request.signal }
    const result = request.method === 'HEAD'
      ? await client.send(new HeadObjectCommand(input), options)
      : await client.send(new GetObjectCommand({ ...input, Range: range || undefined }), options)
    const headers = new Headers({
      'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store',
      'Cross-Origin-Resource-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff',
    })
    if (result.ContentLength !== undefined) headers.set('Content-Length', String(result.ContentLength))
    if (result.ContentRange) headers.set('Content-Range', result.ContentRange)
    const body = 'Body' in result && result.Body ? result.Body.transformToWebStream() : null
    return new Response(body, { status: result.ContentRange ? 206 : 200, headers })
  } catch (error) {
    if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 416) return failure(416)
    return failure(502)
  }
}
