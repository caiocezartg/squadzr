import * as z from 'zod/mini'

/** An unset GitHub variable reaches the build as an empty text, which counts as unset. */
function optionalVariable(pattern: RegExp, message: string) {
  return z.pipe(
    z.transform((value: unknown) => (value === '' ? undefined : value)),
    z.optional(z.string().check(z.regex(pattern, message)))
  )
}

const publicEnvSchema = z.object({
  // `_default` is zod/mini's export for defaults (the name `default` is
  // reserved): missing values fall back, present ones must be a URL.
  NEXT_PUBLIC_API_URL: z._default(z.optional(z.url()), 'http://localhost:3000'),
  // Sentry's kill switch: unset or empty, the browser does not load the SDK. Same rule as the API's.
  NEXT_PUBLIC_SENTRY_DSN: optionalVariable(
    /^https?:\/\/\w+@[\w.:-]+(?:\/[\w.-]+)*\/\d+$/,
    'NEXT_PUBLIC_SENTRY_DSN must look like https://<key>@<host>/<project id>'
  ),
  // The commit the site is built from. It is the release of every reported error.
  NEXT_PUBLIC_SQUADZR_REVISION: optionalVariable(
    /^[0-9a-f]{40}$/,
    'NEXT_PUBLIC_SQUADZR_REVISION must be a full commit SHA'
  ),
})

/** Validates the public variables and throws when one is invalid. `next.config.ts` calls it while the build loads the config, so a bad value fails the build. */
function parsePublicEnv(source: {
  NEXT_PUBLIC_API_URL?: string | undefined
  NEXT_PUBLIC_SENTRY_DSN?: string | undefined
  NEXT_PUBLIC_SQUADZR_REVISION?: string | undefined
}) {
  const result = publicEnvSchema.safeParse(source)

  if (!result.success) {
    console.error('Invalid environment variables:', z.treeifyError(result.error))
    throw new Error('Invalid environment variables')
  }

  return result.data
}

// Next inlines NEXT_PUBLIC_* values only where the variable is read by its literal name.
export const env = parsePublicEnv({
  NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
  NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
  NEXT_PUBLIC_SQUADZR_REVISION: process.env.NEXT_PUBLIC_SQUADZR_REVISION,
})

export const WS_URL = env.NEXT_PUBLIC_API_URL.replace(/^http/, 'ws') + '/ws'
