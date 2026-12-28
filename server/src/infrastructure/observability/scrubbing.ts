import type { BunOptions, ErrorEvent, EventHint, Exception, Log, StackFrame } from '@sentry/bun'
import { REQUEST_COMPLETED } from '@infrastructure/plugins/request-log.plugin'
import { errorChain, errorCode, safeErrorMessage } from './error-message'

// What leaves for Sentry is rebuilt here field by field. A field that is not named below never leaves, so
// one that a new SDK version or a new log call adds stays home until someone names it. Breadcrumbs have no
// field at all: an event is rebuilt without them.

type Span = Parameters<NonNullable<BunOptions['beforeSendSpan']>>[0]

const REQUEST_LOG_FIELDS = [
  'method',
  'route',
  'path',
  'statusCode',
  'durationMs',
  'reqId',
  'userId',
  // Added by the SDK.
  'sentry.release',
  'sentry.environment',
  'sentry.origin',
  'sentry.sdk.name',
  'sentry.sdk.version',
  'sentry.trace.parent_span_id',
]

const SPAN_FIELDS = [
  'http.request.method',
  'http.route',
  'http.response.status_code',
  // Added by the SDK.
  'sentry.op',
  'sentry.origin',
  'sentry.status.message',
  'sentry.sample_rate',
  'sentry.trace_lifecycle',
  'sentry.segment.name',
  'sentry.segment.name.source',
  'sentry.segment.id',
  'sentry.release',
  'sentry.environment',
  'sentry.sdk.name',
  'sentry.sdk.version',
]

/** What the error handler, or the Better Auth route, logs next to an error of a request. */
const EVENT_REQUEST_FIELDS = ['method', 'path', 'statusCode', 'reason']

function pick(
  source: Readonly<Record<string, unknown>> | undefined,
  fields: readonly string[]
): Record<string, unknown> {
  return Object.fromEntries(
    fields.filter((field) => source?.[field] != null).map((field) => [field, source?.[field]])
  )
}

function decoded(path: string): string {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}

/**
 * The path, or the route pattern when the path carries a Discord invite code: whoever holds the code can
 * enter the server. The router decodes a path before it matches, so an encoded one is recognized too.
 */
function withoutInviteCode(fields: Record<string, unknown>): Record<string, unknown> {
  const { path } = fields
  if (typeof path !== 'string' || !/\binvites?\//i.test(decoded(path))) return fields
  return { ...fields, path: '/api/discord/invites/:code' }
}

/** Null for every line but the request log. */
export function scrubLog(log: Log): Log | null {
  if (log.message !== REQUEST_COMPLETED) return null
  return {
    level: log.level,
    message: log.message,
    attributes: withoutInviteCode(pick(log.attributes, REQUEST_LOG_FIELDS)),
  }
}

export function scrubSpan(span: Span): Span {
  const { trace_id, parent_span_id, span_id, name, start_timestamp, end_timestamp } = span
  return {
    trace_id,
    ...(parent_span_id && { parent_span_id }),
    span_id,
    name,
    start_timestamp,
    ...(end_timestamp !== undefined && { end_timestamp }),
    status: span.status,
    is_segment: span.is_segment,
    attributes: pick(span.attributes, SPAN_FIELDS),
  }
}

function scrubFrame(frame: StackFrame): StackFrame {
  const { filename, function: name, module, lineno, colno, in_app } = frame
  return { filename, function: name, module, lineno, colno, in_app }
}

/** Whether a message repeats that of another error of the chain which cannot leave as it is. */
function repeatsUnsafeMessage(error: Error, chain: readonly Error[]): boolean {
  return chain.some(
    (other) =>
      other !== error &&
      other.message !== '' &&
      error.message.includes(other.message) &&
      safeErrorMessage(other) !== other.message
  )
}

function scrubException(exception: Exception, chain: readonly Error[], line: string): Exception {
  const { type, stacktrace, mechanism } = exception
  // An error that is not found again keeps the line it was logged with, not its own text.
  const error = chain.find((candidate) => candidate.message === exception.value)
  const message = error && !repeatsUnsafeMessage(error, chain) ? safeErrorMessage(error) : undefined
  const code = errorCode(error)
  return {
    type,
    value: `${message ?? line}${code ? ` (${code})` : ''}`,
    ...(stacktrace && { stacktrace: { frames: stacktrace.frames?.map(scrubFrame) } }),
    ...(mechanism && { mechanism: { type: mechanism.type, handled: mechanism.handled } }),
  }
}

/** Null for a client error, which the error handler logs outside production. */
export function scrubEvent(event: ErrorEvent, hint: EventHint): ErrorEvent | null {
  const logged = event.contexts?.pino
  const status = logged?.statusCode
  if (typeof status === 'number' && status < 500) return null

  const chain = errorChain(hint.originalException)
  const text = String(logged?.msg ?? event.message ?? '')
  // A line logged without a message of its own gets the error's from Pino.
  const line = text === '' || chain.some((error) => error.message === text) ? 'Error' : text

  const request = withoutInviteCode(pick(logged, EVENT_REQUEST_FIELDS))
  const trace = event.contexts?.trace
  const exceptions = event.exception?.values
  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    logger: event.logger,
    release: event.release,
    environment: event.environment,
    transaction: event.transaction,
    sdk: { settings: { infer_ip: 'never' } },
    contexts: {
      ...(trace && { trace: { trace_id: trace.trace_id, span_id: trace.span_id } }),
      ...(Object.keys(request).length > 0 && { request }),
      log: { line },
    },
    ...(exceptions
      ? {
          exception: { values: exceptions.map((value) => scrubException(value, chain, line)) },
        }
      : { message: line }),
  }
}
