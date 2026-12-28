import { isIPv6 } from 'node:net'
import { IgdbRequestError } from '@infrastructure/igdb/igdb-client'

/**
 * SQLSTATE classes whose messages name schema objects and states only. The others can quote a value: class 22
 * repeats the input it refuses, and P0001 is whatever a trigger wrote.
 */
const VALUE_FREE_SQLSTATE = /^(?:08|23|25|40|42|53|55|57)/

const QUERY_AND_FRAGMENT = /(\bhttps?:\/\/[^\s?#]*)[?#]\S*/gi
const URL_CREDENTIALS = /(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@]*@/gi
const EMAIL = /[^\s@"'<>]+@[^\s@"'<>]+\.[a-z]{2,}/gi
const IPV4 = /\b\d{1,3}(?:\.\d{1,3}){3}\b/g
const MAYBE_IPV6 = /[0-9a-f:]+(?:\.\d+)*/gi
const QUOTED = /"[^"]*"/g

function isDatabaseError(error: Error): error is Error & { code: string } {
  return 'severity' in error && 'code' in error && typeof error.code === 'string'
}

function embedsQueryParameters(error: Error): boolean {
  return 'params' in error || /^Failed query:|\bparams:/i.test(error.message)
}

/** The error's message when it can leave this machine, without what it may quote; undefined when it cannot. */
export function safeErrorMessage(error: Error): string | undefined {
  if (embedsQueryParameters(error)) return undefined
  if (isDatabaseError(error)) {
    return VALUE_FREE_SQLSTATE.test(error.code) ? error.message : undefined
  }
  // A JSON parser quotes the text it could not read.
  if (error instanceof SyntaxError) return undefined
  // Its message ends with the response body.
  const message =
    error instanceof IgdbRequestError
      ? `IGDB request to ${error.url} failed with status ${error.status}`
      : error.message

  return message
    .replace(URL_CREDENTIALS, '$1')
    .replace(QUERY_AND_FRAGMENT, '$1')
    .replace(EMAIL, '[email]')
    .replace(IPV4, '[ip]')
    .replace(MAYBE_IPV6, (text) => (isIPv6(text) ? '[ip]' : text))
    .replace(QUOTED, '"…"')
}

/** An error, its causes and the errors it groups. */
export function errorChain(error: unknown, seen = new Set<Error>()): Error[] {
  if (!(error instanceof Error) || seen.has(error)) return [...seen]
  seen.add(error)
  errorChain(error.cause, seen)
  if (error instanceof AggregateError) for (const inner of error.errors) errorChain(inner, seen)
  return [...seen]
}

/** A SQLSTATE or a system error code such as `ECONNREFUSED`: a fixed vocabulary, never user text. */
export function errorCode(error: Error | undefined): string | undefined {
  const code = error && 'code' in error ? error.code : undefined
  return typeof code === 'string' && /^[A-Z0-9_]{1,40}$/.test(code) ? code : undefined
}
