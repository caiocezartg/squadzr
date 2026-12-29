import { channel, tracingChannel } from 'node:diagnostics_channel'
import * as Sentry from '@sentry/bun'
import type { FastifyInstance } from 'fastify'
import type { Env } from '@config/env'
import { AUTH_FAILURE_LINE } from '@infrastructure/auth/auth-failure-line'
import { isHealthPath } from '@infrastructure/plugins/edge-guard.plugin'
import { createHourlyCap } from './hourly-cap'
import { scrubEvent, scrubLog, scrubSpan } from './scrubbing'

const MAX_EVENTS_PER_HOUR = 100
/** Inside the total, so a visitor who provokes these cannot hide other errors. */
const MAX_AUTH_EVENTS_PER_HOUR = 5
const MAX_LOGS_PER_HOUR = 20_000
const FLUSH_TIMEOUT_MS = 2_000

/**
 * Bun 1.3.8 garbage-collects a diagnostics channel, subscribers included, when only a library loaded later
 * would ask for it again. These references keep the two this module depends on: the second is the one
 * `pinoIntegration` subscribes to.
 */
const channels = {
  fastify: channel('fastify.initialization'),
  pino: tracingChannel('pino_asJson'),
}

export interface Observability {
  /** Sends what is still queued, for a bounded time, whether or not Sentry answers. */
  close(): Promise<void>
}

export type ObservabilityEnv = Pick<
  Env,
  'NODE_ENV' | 'SENTRY_TRACES_SAMPLE_RATE' | 'SQUADZR_REVISION'
>

/**
 * One span per request, with the fields named here and no others. The SDK's own HTTP instrumentation is not
 * used: it copies headers and addresses into spans and continues the trace a client's `baggage` names.
 */
function traceRequests(fastify: FastifyInstance): void {
  const spans = new WeakMap<object, Sentry.Span>()

  fastify.addHook('onRequest', (request, _reply, done) => {
    // An upgrade lives as long as its socket, not as long as a request.
    if (request.headers.upgrade !== undefined) return done()

    const route = request.routeOptions.url
    const name = `${request.method} ${route ?? 'unmatched'}`
    Sentry.withIsolationScope((scope) => {
      scope.setTransactionName(name)
      if (isHealthPath(request.url)) return done()

      Sentry.startNewTrace(() =>
        Sentry.startSpanManual(
          {
            name,
            op: 'http.server',
            attributes: {
              'sentry.segment.name.source': 'route',
              'http.request.method': request.method,
              'http.route': route,
            },
          },
          (span) => {
            spans.set(request, span)
            done()
          }
        )
      )
    })
  })

  fastify.addHook('onResponse', (request, reply, done) => {
    const span = spans.get(request)
    if (span) {
      Sentry.setHttpStatus(span, reply.statusCode)
      span.end()
    }
    done()
  })
}

/**
 * Starts Sentry. Errors and the request log come from Pino, so every `log.error` is one event, background
 * work included. Only the integrations listed here run: the default ones collect request data, console
 * output and outgoing URLs, and add trace headers to outgoing requests.
 */
export function startSentry(
  dsn: string,
  env: ObservabilityEnv,
  transport: Sentry.BunOptions['transport'] = Sentry.makeFetchTransport
): Observability {
  let app: FastifyInstance | undefined
  // These lines stay on stdout: only the request log and errors leave.
  const cap = (kind: 'events' | 'auth events' | 'logs', limit: number) =>
    createHourlyCap(limit, {
      firstDrop: () => app?.log.warn({ kind, limit }, 'Sentry hourly cap reached'),
      total: (dropped) => app?.log.warn({ kind, limit, dropped }, 'Sentry hourly cap total'),
    })
  const events = cap('events', MAX_EVENTS_PER_HOUR)
  const authEvents = cap('auth events', MAX_AUTH_EVENTS_PER_HOUR)
  const logs = cap('logs', MAX_LOGS_PER_HOUR)

  Sentry.init({
    dsn,
    transport,
    environment: env.NODE_ENV,
    release: env.SQUADZR_REVISION,
    tracesSampleRate: env.SENTRY_TRACES_SAMPLE_RATE,
    defaultIntegrations: false,
    integrations: [
      Sentry.linkedErrorsIntegration(),
      Sentry.pinoIntegration({
        log: { levels: ['info'] },
        error: { levels: ['error', 'fatal'] },
      }),
    ],
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    // Bun 1.3.8 does not support it; asking for it only prints a warning.
    enableRuntimeChannelInjection: false,
    tracePropagationTargets: [],
    maxBreadcrumbs: 0,
    sendClientReports: false,
    beforeSend(event, hint) {
      const scrubbed = scrubEvent(event, hint)
      if (!scrubbed) return null
      if (scrubbed.contexts?.log?.line === AUTH_FAILURE_LINE && !authEvents.allow()) return null
      return events.allow() ? scrubbed : null
    },
    beforeSendLog(log) {
      const scrubbed = scrubLog(log)
      return scrubbed && logs.allow() ? scrubbed : null
    },
    beforeSendSpan: scrubSpan,
  })

  // Fastify announces each instance it creates, so `buildApp` needs to know nothing about Sentry.
  const onFastify = (message: unknown) => {
    app = (message as { fastify: FastifyInstance }).fastify
    traceRequests(app)
  }
  channels.fastify.subscribe(onFastify)

  return {
    async close() {
      channels.fastify.unsubscribe(onFastify)
      events.end()
      authEvents.end()
      logs.end()
      await Sentry.close(FLUSH_TIMEOUT_MS)
    },
  }
}
