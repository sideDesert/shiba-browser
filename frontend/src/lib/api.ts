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

export const api = {
  get<T>(path: Path, schema: z.ZodType<T>, options?: Options) {
    return request('GET', path, schema, options)
  },
  post<T>(path: Path, body: Json | undefined, schema: z.ZodType<T>, options?: Options) {
    return request('POST', path, schema, options, body)
  },
  put<T>(path: Path, body: Json | undefined, schema: z.ZodType<T>, options?: Options) {
    return request('PUT', path, schema, options, body)
  },
  patch<T>(path: Path, body: Json | undefined, schema: z.ZodType<T>, options?: Options) {
    return request('PATCH', path, schema, options, body)
  },
  delete<T>(path: Path, schema: z.ZodType<T>, options?: Options) {
    return request('DELETE', path, schema, options)
  },
}
