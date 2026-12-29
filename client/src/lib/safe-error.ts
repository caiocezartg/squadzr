import { ApiClientError, ApiContractError } from './api-contract'
import { maskPath } from './mask-path'

/**
 * The texts of an error message that may leave the browser or enter a Worker log. An error message is free
 * text: it can quote a name, a chat message or an address. Only what matches here is kept, and every
 * alternative is a fixed text, so what is kept never holds a value.
 */
const KNOWN_TEXT = new RegExp(
  [
    'Minified React error #\\d+',
    'Hydration failed',
    'Cannot (?:read|set) properties of (?:undefined|null)',
    '(?:undefined|null) is not an object',
    'is not (?:a function|a constructor|defined|iterable)',
    'Maximum call stack size exceeded',
    'too much recursion',
    'Failed to fetch dynamically imported module',
    'error loading dynamically imported module',
    'Importing a module script failed',
    'Failed to fetch',
    'fetch failed',
    'Load failed',
    'NetworkError when attempting to fetch resource',
    'Network connection lost',
    'The operation (?:was aborted|timed out)',
    "Failed to execute '(?:removeChild|insertBefore)' on 'Node'",
  ].join('|')
)

const MESSAGE_WITHHELD = '(message withheld)'

/** An error code of the API, such as `ROOM_FULL`: a fixed vocabulary, never user text. */
const ERROR_CODE = /^[A-Z][A-Z0-9_]{1,39}$/

/** The error's class name, or `Error` when the name is not one a class can have. */
export function safeErrorName(error: unknown): string {
  return error instanceof Error && /^[A-Za-z_$][\w$]{0,59}$/.test(error.name) ? error.name : 'Error'
}

/** What an error may say about itself outside this app: the kind of failure, never the data in it. */
export function safeErrorMessage(error: unknown): string {
  if (error instanceof ApiContractError) {
    return `Invalid response for ${error.method} ${maskPath(error.path)} (HTTP ${error.status})`
  }
  if (error instanceof ApiClientError) {
    const code = error.code !== undefined && ERROR_CODE.test(error.code) ? ` ${error.code}` : ''
    return `HTTP ${error.status}${code}`
  }
  if (!(error instanceof Error)) return MESSAGE_WITHHELD
  return KNOWN_TEXT.exec(error.message)?.[0] ?? MESSAGE_WITHHELD
}

/** The stack after the message it repeats, or nothing when the message is not found in it. */
function stackFrames(error: Error): string {
  const stack = error.stack ?? ''
  const start = stack.indexOf(error.message)
  return start === -1 ? '' : stack.slice(start + error.message.length)
}

/** One text for a log line, in place of the error object, whose message and fields can hold user data. */
export function describeError(error: unknown): string {
  const summary = `${safeErrorName(error)}: ${safeErrorMessage(error)}`
  return error instanceof Error ? summary + stackFrames(error) : summary
}
