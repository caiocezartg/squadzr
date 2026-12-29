// Production entry point: the only module that starts a listener. Everything it
// wires lives in `./app`, which is side-effect free and safe to import in tests.
import { loadEnv } from '@config/env'

async function start(): Promise<void> {
  const env = loadEnv()
  // Sentry starts before the application modules load. Without a DSN its SDK does not load at all.
  const sentry = env.SENTRY_DSN
    ? (await import('@infrastructure/observability/sentry')).startSentry(env.SENTRY_DSN, env)
    : undefined
  const { buildApp } = await import('./app')
  const server = await buildApp({ env })

  const shutdown = async (signal: string) => {
    server.log.info(`Received ${signal}, shutting down gracefully...`)
    await server.close()
    await sentry?.close()
    process.exit(0)
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))

  try {
    await server.listen({
      port: env.PORT,
      host: env.HOST,
    })

    server.log.info(`Server running at http://${env.HOST}:${env.PORT}`)
  } catch (error) {
    server.log.error(error)
    await sentry?.close()
    process.exit(1)
  }
}

start()
