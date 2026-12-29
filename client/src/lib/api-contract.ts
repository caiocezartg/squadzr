import type { z } from 'zod'
import { describeContractIssues, type ContractIssue } from '@squadzr/schemas'
import { maskPath } from './mask-path'

/** An HTTP error response the server answered with its error contract. */
export class ApiClientError extends Error {
  public readonly status: number
  public readonly code?: string
  /** How long the server asked the caller to wait, in milliseconds, when it said so. */
  public readonly retryAfterMs?: number

  constructor(message: string, status: number, code?: string, retryAfterMs?: number) {
    super(message)
    this.name = 'ApiClientError'
    this.status = status
    this.code = code
    this.retryAfterMs = retryAfterMs
  }
}

/** A response, successful or not, whose body does not match its contract in @squadzr/schemas. */
export class ApiContractError extends Error {
  public readonly code = 'INVALID_RESPONSE'
  public readonly method: string
  public readonly path: string
  public readonly status: number
  public readonly issues: ContractIssue[]

  constructor(method: string, path: string, status: number, issues: ContractIssue[]) {
    super(`Invalid response for ${method} ${path}`)
    this.name = 'ApiContractError'
    this.method = method
    this.path = path
    this.status = status
    this.issues = issues
  }
}

export interface ResponseContext {
  method: string
  path: string
  status: number
}

/**
 * Parses a response body against its contract. A mismatch logs its diagnostics and throws
 * `ApiContractError`, so unvalidated data never leaves the API layer.
 */
export function parseApiResponse<S extends z.ZodType>(
  schema: S,
  { method, path, status }: ResponseContext,
  data: unknown
): z.output<S> {
  const result = schema.safeParse(data)
  if (result.success) return result.data

  // The query string, the ids and codes of the path and the response body stay out of the diagnostics.
  const [pathname = path] = path.split('?')
  const issues = describeContractIssues(result.error)
  console.error('Invalid API response:', { method, path: maskPath(path), status, issues })
  throw new ApiContractError(method, pathname, status, issues)
}

/** A 401, whatever body it carried, is the API saying the viewer has no session. */
export function isUnauthorized(error: unknown): boolean {
  return (
    (error instanceof ApiClientError || error instanceof ApiContractError) && error.status === 401
  )
}
