import { z } from 'zod'

export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

type Options = Omit<RequestInit, 'body' | 'method'>
type Path = string | URL
type Json = string | number | boolean | null | readonly Json[] | { readonly [key: string]: Json }

const errorBody = z.object({
  code: z.string().optional(),
  error: z.string().optional(),
  message: z.string().optional(),
})

export function fetchResponse(path: Path, options: RequestInit = {}) {
  return fetch(path, { cache: 'no-store', ...options })
}

async function request<T>(method: string, path: Path, schema: z.ZodType<T>, options: Options = {}, body?: Json) {
  const headers = new Headers(options.headers)
  if (!headers.has('Accept')) headers.set('Accept', 'application/json')
  if (body !== undefined) headers.set('Content-Type', 'application/json')
  const response = await fetchResponse(path, { ...options, method, headers, body: JSON.stringify(body) })
  return parse(response, schema)
}

async function parse<T>(response: Response, schema: z.ZodType<T>) {
  const text = await response.text()
  let value: unknown
  if (text) {
    try {
      value = JSON.parse(text)
    } catch {
      if (response.ok) throw new ApiError(response.status, 'invalid_json', 'The server returned invalid JSON.')
    }
  }
  if (!response.ok) {
    const issue = errorBody.safeParse(value).data ?? {}
    throw new ApiError(response.status, issue.code ?? issue.error ?? 'request_failed',
      issue.message || 'The request failed (HTTP ' + response.status + ').')
  }
  const result = schema.safeParse(value)
  if (!result.success) throw new ApiError(response.status, 'invalid_response', 'The server returned an unexpected response.')
  return result.data
}

const validators = new WeakMap<object, { url: string; schema: z.ZodType; tag: string }>()

async function getValidated<T extends object>(path: Path, schema: z.ZodType<T>, previous?: T, options: Options = {}) {
  const url = String(path)
  const headers = new Headers(options.headers)
  headers.set('Accept', 'application/json')
  headers.delete('If-None-Match')
  const saved = previous && validators.get(previous)
  const tag = saved && saved.url === url && saved.schema === schema && saved.tag
  if (tag) headers.set('If-None-Match', tag)
  const response = await fetchResponse(path, { ...options, cache: 'no-store', method: 'GET', headers })
  const current = response.headers.get('ETag')
  if (response.status === 304 && previous && tag && tag === current) return previous
  const data = await parse(response, schema)
  if (current) validators.set(data, { url, schema, tag: current })
  return data
}

function write(method: 'POST' | 'PUT' | 'PATCH') {
  return <T>(path: Path, body: Json | undefined, schema: z.ZodType<T>, options?: Options) =>
    request(method, path, schema, options, body)
}

export const api = {
  getValidated,
  get: <T>(path: Path, schema: z.ZodType<T>, options?: Options) => request('GET', path, schema, options),
  delete: <T>(path: Path, schema: z.ZodType<T>, options?: Options) => request('DELETE', path, schema, options),
  post: write('POST'),
  put: write('PUT'),
  patch: write('PATCH'),
}
