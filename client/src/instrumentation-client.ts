import { env } from '@/env'
import { startErrorReporting } from '@/lib/error-reporting/start'

// The framework runs this file in the browser before it hydrates the page.
if (env.NEXT_PUBLIC_SENTRY_DSN) {
  startErrorReporting({
    dsn: env.NEXT_PUBLIC_SENTRY_DSN,
    release: env.NEXT_PUBLIC_SQUADZR_REVISION,
  })
}
