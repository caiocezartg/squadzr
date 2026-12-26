import fp from 'fastify-plugin'
import type { FastifyInstance } from 'fastify'

/**
 * No response is stored unless its route says otherwise. Without the header a browser keeps every answer,
 * and on a Back or Forward navigation it reuses them while the page loads: a player who joined a Squad then
 * read the Lobby from before the join. Runs first, so a refusal and an error carry the header too.
 */
async function responseCachingPlugin(fastify: FastifyInstance): Promise<void> {
  fastify.addHook('onRequest', async (_request, reply) => {
    reply.header('cache-control', 'no-store')
  })
}

export default fp(responseCachingPlugin, {
  name: 'response-caching',
  fastify: '5.x',
})
