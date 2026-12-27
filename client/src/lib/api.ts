import type { z } from 'zod'
import { errorResponseSchema } from '@squadzr/schemas'
import { env } from '@/env'
import { ApiClientError, parseApiResponse } from './api-contract'

export { ApiClientError, ApiContractError } from './api-contract'

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE'

interface RequestConfig {
  readonly method: Method
  readonly url: string
  readonly data?: unknown
  /** Lets the caller abandon the request, as a search that a newer term superseded. */
  readonly signal?: AbortSignal
  /** Lets the request finish after the page that sent it is gone. */
  readonly keepalive?: boolean
}

function absoluteUrl(path: string): string {
  return `${env.NEXT_PUBLIC_API_URL.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
}

/**
 * The browser's client speaks for the browser: it sends the session cookie, which only a browser holds,
 * and no edge secret. A server render that reaches it, such as a suspended read whose server prefetch
 * failed, would call the API as an anonymous caller the origin lock may refuse, and could answer with
 * another viewer's view of the data. So it refuses to run there: the read throws, the nearest Suspense
 * boundary is rendered by the browser instead, and the browser reads with the viewer's cookie. The
 * server's own reads go through `serverApi`.
 */
function assertInBrowser(): void {
  if (typeof window === 'undefined') {
    throw new Error('The browser API client cannot run on the server; read through serverApi.')
  }
}

/** The body as the server sent it: the parsed JSON, or the raw text when it is not JSON. */
async function readBody(response: Response): Promise<unknown> {
  const text = await response.text()
  if (text === '') return undefined

  try {
    return JSON.parse(text) as unknown
  } catch {
    return text
  }
}

/** The wait in a `Retry-After` header given in seconds, in milliseconds; an HTTP date or junk is ignored. */
function retryAfterHeaderMs(response: Response): number | undefined {
  const seconds = Number(response.headers.get('Retry-After'))
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds * 1000) : undefined
}

/**
 * Sends a request with the session cookie. A non-2xx response throws `ApiClientError` with the
 * server's error code. With a schema, the response body is parsed before it is returned and a
 * mismatch throws `ApiContractError`. Without one, the body is discarded, so unvalidated data never
 * leaves this module.
 */
async function request<S extends z.ZodType>(
  { method, url, data, signal, keepalive }: RequestConfig,
  schema: S | undefined
): Promise<z.output<S> | void> {
  assertInBrowser()
  const hasBody = data !== undefined
  const response = await fetch(absoluteUrl(url), {
    method,
    credentials: 'include',
    signal,
    keepalive,
    headers: hasBody
      ? { Accept: 'application/json', 'Content-Type': 'application/json' }
      : { Accept: 'application/json' },
    body: hasBody ? JSON.stringify(data) : undefined,
  })
  const body = await readBody(response)
  const context = { method, path: url, status: response.status }

  if (!response.ok) {
    const error = parseApiResponse(errorResponseSchema, context, body)
    throw new ApiClientError(
      error.message,
      response.status,
      error.error,
      error.retryAfterMs ?? retryAfterHeaderMs(response)
    )
  }
  if (!schema) return
  return parseApiResponse(schema, context, body)
}

function get<S extends z.ZodType>(
  path: string,
  schema: S,
  signal?: AbortSignal
): Promise<z.output<S>> {
  return request({ method: 'GET', url: path, signal }, schema) as Promise<z.output<S>>
}

function send(method: Exclude<Method, 'GET' | 'DELETE'>) {
  function call(
    path: string,
    body?: unknown,
    schema?: undefined,
    options?: Pick<RequestConfig, 'keepalive'>
  ): Promise<void>
  function call<S extends z.ZodType>(path: string, body: unknown, schema: S): Promise<z.output<S>>
  function call<S extends z.ZodType>(
    path: string,
    body?: unknown,
    schema?: S,
    options?: Pick<RequestConfig, 'keepalive'>
  ): Promise<z.output<S> | void> {
    return request({ method, url: path, data: body, ...options }, schema)
  }
  return call
}

function remove(path: string): Promise<void>
function remove<S extends z.ZodType>(path: string, schema: S): Promise<z.output<S>>
function remove<S extends z.ZodType>(path: string, schema?: S): Promise<z.output<S> | void> {
  return request({ method: 'DELETE', url: path }, schema)
}

export const api = {
  get,
  post: send('POST'),
  put: send('PUT'),
  delete: remove,
}
