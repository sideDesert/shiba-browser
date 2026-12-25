export const privateHeaders = { 'Cache-Control': 'private, no-store' }

export function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: privateHeaders })
}

export function noContent() {
  return new Response(null, { status: 204, headers: privateHeaders })
}

export class RequestFailure extends Error {
  constructor(readonly status: number, message: string, readonly code?: string) { super(message) }
}

export function endpoint(dispatch: (request: Request) => Promise<unknown>, fallback: () => RequestFailure) {
  return async ({ request }: { request: Request }) => {
    try {
      const result = await dispatch(request)
      return result instanceof Response ? result : json(result)
    } catch (error) {
      const { status, message, code } = error instanceof RequestFailure ? error : fallback()
      return json({ code, message }, status)
    }
  }
}
