import { sentryVitePlugin } from '@sentry/vite-plugin'
import { defineConfig, type Plugin } from 'vite'
import vinext from 'vinext'
import { cloudflare } from '@cloudflare/vite-plugin'

/**
 * Uploads the browser's source maps to Sentry when the deploy has a token. Without one there is no plugin and no
 * source map, so the build is the same as before. The plugin takes the maps out of the bundle before it is
 * written: none is ever served. Each script and its map share a Debug ID. A failed upload only warns, so
 * Sentry cannot stop a deploy.
 */
function sourceMapUpload(): Plugin[] {
  if (!process.env.SENTRY_AUTH_TOKEN) return []

  return sentryVitePlugin({
    authToken: process.env.SENTRY_AUTH_TOKEN,
    org: process.env.SENTRY_ORG,
    project: process.env.SENTRY_PROJECT,
    // The browser gets its release from the environment (`src/env.ts`). Maps are found by Debug ID, so Sentry
    // needs no release record and no list of commits, which names their authors.
    release: {
      name: process.env.NEXT_PUBLIC_SQUADZR_REVISION,
      inject: false,
      create: false,
      finalize: false,
      setCommits: false,
    },
    telemetry: false,
    errorHandler: (error) => console.warn(`Source maps were not uploaded: ${error.message}`),
  }).map((plugin) => ({
    ...plugin,
    applyToEnvironment: (environment) => environment.name === 'client',
  }))
}

// No cache adapter and no image optimizer: `revalidate` keeps its response in each isolate's memory
// and `next/image` serves Discord avatars from their own CDN (docs/adr/0006).
export default defineConfig({
  plugins: [
    vinext(),
    cloudflare({
      viteEnvironment: {
        name: 'rsc',
        childEnvironments: ['ssr'],
      },
    }),
    // Last, so the maps it uploads describe the scripts as the other plugins left them.
    sourceMapUpload(),
  ],
})
