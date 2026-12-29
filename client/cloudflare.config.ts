import { bindings, defineConfig, defineWorker } from 'cf/config'

export default defineConfig({
  worker: defineWorker({
    name: 'squadzr-web',
    entrypoint: 'vinext/server/fetch-handler',
    compatibilityDate: '2026-11-10',
    compatibilityFlags: ['nodejs_compat'],
    // The Worker serves the apex; `www.squadzr.app` is redirected to it by a Cloudflare rule.
    domains: ['squadzr.app'],
    assets: {
      htmlHandling: 'none',
      notFoundHandling: 'none',
      runWorkerFirst: ['/*', '!/_next/static/*', '!/*/_next/static/*'],
    },
    // Only the app's own log lines are kept: an invocation log carries the request's headers and the
    // visitor's address, so it is off, and a later export of the logs cannot include it.
    observability: { enabled: true, redactQueryString: true, logs: { invocationLogs: false } },
    env: {
      ASSETS: bindings.assets(),
      // The edge secret the Next server sends to the API. Set once with `cf`, never in the repository.
      EDGE_AUTH_TOKEN: bindings.secret(),
    },
  }),
})
