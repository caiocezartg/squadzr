import type { ErrorEvent, EventHint, Exception, StackFrame } from '@sentry/browser'
import { maskPath } from '@/lib/mask-path'
import { safeErrorMessage, safeErrorName } from '@/lib/safe-error'

// What leaves for Sentry is rebuilt here field by field, like the API's reports. A field that is not named below
// never leaves, so one that a new SDK version adds stays home until someone names it.

const EXTENSION_URL = /^(?:[a-z-]+-extension:|webkit-masked-url:)/

/** Whether the code that threw belongs to a browser extension. The SDK lists the throwing frame last. */
export function isExtensionError(event: ErrorEvent): boolean {
  const frames = event.exception?.values?.[0]?.stacktrace?.frames
  return EXTENSION_URL.test(frames?.at(-1)?.filename ?? '')
}

/**
 * Where a script lives. Our own files keep their address, which source maps are found by. Any other address of
 * this site is a page with an inline script, so its path is masked, and another site shows its origin only.
 */
function scrubScriptUrl(address: string | undefined): string | undefined {
  if (address === undefined || !URL.canParse(address)) return undefined
  const { origin, pathname } = new URL(address)
  if (origin !== window.location.origin) return origin === 'null' ? undefined : origin
  return origin + (pathname.startsWith('/_next/static/') ? pathname : maskPath(pathname))
}

const FUNCTION_NAME = /^(?:(?:async|new) )?[\w$.<>#*/]+(?: \[as [\w$]+\])?$/

/**
 * A function's name, unless the message holds it too: the SDK reads a line of the message that looks like a
 * frame as one. Sentry finds a name left out here in the source map.
 */
function scrubFunctionName(name: string | undefined, message: string): string | undefined {
  return name && FUNCTION_NAME.test(name) && !message.includes(name) ? name : undefined
}

function scrubFrame(frame: StackFrame, message: string): StackFrame {
  return {
    filename: scrubScriptUrl(frame.filename),
    function: scrubFunctionName(frame.function, message),
    lineno: frame.lineno,
    colno: frame.colno,
    in_app: frame.in_app,
  }
}

function scrubException({ stacktrace, mechanism }: Exception, error: unknown): Exception {
  const message = error instanceof Error ? error.message : ''
  return {
    type: safeErrorName(error),
    value: safeErrorMessage(error),
    ...(stacktrace && {
      stacktrace: { frames: stacktrace.frames?.map((frame) => scrubFrame(frame, message)) },
    }),
    ...(mechanism && { mechanism: { type: mechanism.type, handled: mechanism.handled } }),
  }
}

/** The Debug ID of each script in the stack, which Sentry finds its source map by. */
function scrubDebugMeta(event: ErrorEvent): ErrorEvent['debug_meta'] {
  const images = event.debug_meta?.images?.flatMap((image) => {
    if (image.type !== 'sourcemap') return []
    const { type, debug_id } = image
    return [{ type, debug_id, code_file: scrubScriptUrl(image.code_file) ?? '' }]
  })
  return images?.length ? { images } : undefined
}

export function scrubEvent(event: ErrorEvent, hint: EventHint): ErrorEvent {
  const { pathname } = hint.data as { pathname: string }
  const page = maskPath(pathname)
  const debugMeta = scrubDebugMeta(event)

  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    release: event.release,
    environment: event.environment,
    transaction: page,
    request: { url: window.location.origin + page },
    sdk: { settings: { infer_ip: 'never' } },
    exception: {
      values: event.exception?.values?.map((value) =>
        scrubException(value, hint.originalException)
      ),
    },
    ...(debugMeta && { debug_meta: debugMeta }),
  }
}
