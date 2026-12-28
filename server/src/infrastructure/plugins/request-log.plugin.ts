import type { FastifyInstance } from 'fastify'
import fp from 'fastify-plugin'
import { isHealthPath } from './edge-guard.plugin'

export const REQUEST_COMPLETED = 'request completed'

/**
 * One line per finished request, in place of Fastify's two. It holds no query string (it can carry an OAuth
 * `code`) and names the user only when the request already resolved a session. A health check that succeeds
 * is not logged: the platform probes it every few seconds.
 */
async function requestLogPlugin(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('onResponse', async (request, reply) => {
    if (isHealthPath(request.url) && reply.statusCode < 400) return

    const [path] = request.url.split('?')
    request.log.info(
      {
        method: request.method,
        // Absent when no route matched.
        route: request.routeOptions.url,
        path,
        statusCode: reply.statusCode,
        durationMs: Math.round(reply.elapsedTime),
        userId: request.session?.user.id,
        // For abuse investigation on the host. Never sent to Sentry. A socket-less request has none.
        remoteAddress: request.socket ? request.ip : undefined,
      },
      REQUEST_COMPLETED
    )
  })
}

export default fp(requestLogPlugin, {
  name: 'request-log',
  fastify: '5.x',
})
