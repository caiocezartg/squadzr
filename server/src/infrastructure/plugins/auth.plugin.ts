import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import fp from 'fastify-plugin'
import {
  createAuth,
  createAuthFailures,
  type Auth,
  type AuthConfig,
  type Session,
} from '@infrastructure/auth'

declare module 'fastify' {
  interface FastifyInstance {
    auth: Auth
  }
  interface FastifyRequest {
    session: Session | null
  }
}

export interface AuthPluginOptions {
  config: AuthConfig
}

/**
 * The headers Better Auth reads. It takes the client address from the leftmost x-forwarded-for entry,
 * which the client writes itself, and keys its sign-in rate limit on it; so the header carries only the
 * address Fastify resolved through the trusted proxy hops.
 */
export function authRequestHeaders(
  incoming: Record<string, string | string[] | undefined>,
  clientIp: string
): Headers {
  const headers = new Headers()
  for (const [key, value] of Object.entries(incoming)) {
    if (!value || key.toLowerCase() === 'x-forwarded-for') continue
    headers.append(key, Array.isArray(value) ? value.join(', ') : value)
  }
  headers.set('x-forwarded-for', clientIp)
  return headers
}

async function authPlugin(fastify: FastifyInstance, options: AuthPluginOptions): Promise<void> {
  const failures = createAuthFailures(fastify.log)
  const auth = createAuth(fastify.db, options.config, failures)

  fastify.decorate('auth', auth)
  fastify.decorateRequest('session', null)

  fastify.route({
    method: ['GET', 'POST'],
    url: '/api/auth/*',
    schema: { hide: true },
    async handler(request: FastifyRequest, reply: FastifyReply) {
      try {
        // Not the Host header: a visitor writes it, and an invalid one would fail here.
        const url = new URL(request.url, options.config.BETTER_AUTH_URL)

        const headers = authRequestHeaders(request.headers, request.ip)

        const req = new Request(url.toString(), {
          method: request.method,
          headers,
          ...(request.body ? { body: JSON.stringify(request.body) } : {}),
        })

        const response = await failures.handle(req, auth.handler, request.log)

        reply.status(response.status)

        const setCookies: string[] = []
        response.headers.forEach((value, key) => {
          if (key.toLowerCase() === 'set-cookie') {
            setCookies.push(value)
          } else {
            reply.header(key, value)
          }
        })
        if (setCookies.length > 0) {
          reply.raw.setHeader('set-cookie', setCookies)
        }

        const body = response.body ? await response.text() : null
        reply.send(body)
      } catch (error) {
        fastify.log.error(error, 'Authentication Error')
        reply.status(500).send({
          error: 'Internal authentication error',
          code: 'AUTH_FAILURE',
        })
      }
    },
  })

  // Session hook for API and WebSocket routes. It reads the session without renewing it: only
  // Better Auth's own endpoints renew it, because only their responses carry the renewed cookie. It runs
  // before schema validation so a guard can answer 401 or 403 ahead of a 400, which tells a signed-out
  // visitor nothing about a route's input.
  const sessionRoutes = ['/api/', '/ws']
  fastify.addHook('preValidation', async (request: FastifyRequest) => {
    if (!sessionRoutes.some((prefix) => request.url.startsWith(prefix))) return
    if (request.url.startsWith('/api/auth')) return

    const session = await auth.api.getSession({
      headers: request.headers as Record<string, string>,
      query: { disableRefresh: true },
    })
    request.session = session
  })
}

export default fp(authPlugin, {
  name: 'auth',
  fastify: '5.x',
  dependencies: ['database'],
})
